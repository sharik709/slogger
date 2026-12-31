//! Local HTTP receiver. Clients POST protocol envelopes to /api/payloads;
//! each one is stamped with a sequence number, kept in a ring buffer
//! (so the UI can replay what arrived before it mounted) and emitted to the UI.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use axum::{
    body::Bytes,
    extract::{DefaultBodyLimit, State},
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tower_http::cors::{Any, CorsLayer};

pub const DEFAULT_PORT: u16 = 23600;
const BACKLOG_CAP: usize = 5000;
const BODY_LIMIT: usize = 20 * 1024 * 1024;
pub const EVENT_NAME: &str = "slogger://request";

#[derive(Clone, Serialize)]
pub struct Received {
    pub seq: u64,
    pub received_at: u64,
    pub request: Value,
}

#[derive(Clone, Serialize, Default)]
pub struct Status {
    pub port: u16,
    pub listening: bool,
    pub error: Option<String>,
}

#[derive(Default)]
pub struct Inner {
    pub seq: u64,
    pub backlog: VecDeque<Received>,
    pub status: Status,
}

pub type Shared = Arc<Mutex<Inner>>;

#[derive(Clone)]
struct Ctx {
    app: AppHandle,
    shared: Shared,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn is_clear_all(request: &Value) -> bool {
    request["payloads"]
        .as_array()
        .is_some_and(|ps| ps.iter().any(|p| p["type"] == "clear_all"))
}

async fn health() -> Json<Value> {
    Json(json!({ "ok": true, "app": "slogger", "protocol": 1 }))
}

async fn receive(State(ctx): State<Ctx>, body: Bytes) -> (StatusCode, Json<Value>) {
    let request: Value = match serde_json::from_slice(&body) {
        Ok(v @ Value::Object(_)) => v,
        Ok(_) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": "body must be a JSON object" }))),
        Err(e) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": e.to_string() }))),
    };
    if !request["payloads"].is_array() {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": "missing payloads array" })));
    }

    let received = {
        let mut inner = ctx.shared.lock().unwrap();
        if is_clear_all(&request) {
            inner.backlog.clear();
        }
        inner.seq += 1;
        let received = Received { seq: inner.seq, received_at: now_ms(), request };
        if inner.backlog.len() >= BACKLOG_CAP {
            inner.backlog.pop_front();
        }
        inner.backlog.push_back(received.clone());
        received
    };
    let _ = ctx.app.emit(EVENT_NAME, &received);
    (StatusCode::OK, Json(json!({ "ok": true })))
}

pub fn router(app: AppHandle, shared: Shared) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any)
        .allow_private_network(true);
    Router::new()
        .route("/api/health", get(health))
        .route("/api/payloads", post(receive))
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .layer(cors)
        .with_state(Ctx { app, shared })
}

pub fn port_from_env() -> u16 {
    std::env::var("SLOGGER_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(DEFAULT_PORT)
}

/// Bind 127.0.0.1 only. A failed bind (port in use) is recorded in Status
/// for the UI instead of crashing the app.
pub async fn serve(app: AppHandle, shared: Shared, port: u16) {
    let addr = ("127.0.0.1", port);
    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(e) => {
            let mut inner = shared.lock().unwrap();
            inner.status = Status { port, listening: false, error: Some(e.to_string()) };
            drop(inner);
            let _ = app.emit("slogger://status", ());
            return;
        }
    };
    shared.lock().unwrap().status = Status { port, listening: true, error: None };
    let _ = app.emit("slogger://status", ());
    if let Err(e) = axum::serve(listener, router(app.clone(), shared.clone())).await {
        let mut inner = shared.lock().unwrap();
        inner.status = Status { port, listening: false, error: Some(e.to_string()) };
        drop(inner);
        let _ = app.emit("slogger://status", ());
    }
}
