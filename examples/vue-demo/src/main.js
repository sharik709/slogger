import { createApp } from "vue";
import { SloggerPlugin } from "slogger-client/vue";
import App from "./App.vue";

createApp(App).use(SloggerPlugin, { project: "vue-demo", catchWindowErrors: true, enabled: import.meta.env.DEV }).mount("#app");
