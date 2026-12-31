<script setup>
import { reactive, ref } from "vue";
import { slog } from "slogger-client/vue";

const count = ref(0);
const form = reactive({ email: "ada@example.com", tags: ["a", "b"], nested: { ok: true } });

function logState() {
  slog("state", form, count).blue().label("App.vue");
}
function newScreen() {
  slog().newScreen("Vue demo");
}
function crash() {
  count.value++;
  throw new Error("handler blew up");
}
</script>

<template>
  <main style="font-family: sans-serif; padding: 24px; display: flex; gap: 8px">
    <button id="log" @click="logState">slog(state)</button>
    <button id="screen" @click="newScreen">new screen</button>
    <button id="crash" @click="crash">throw in handler</button>
    <button id="table" @click="$slog().table(form).green()">$slog().table()</button>
  </main>
</template>
