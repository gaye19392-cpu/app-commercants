/**
 * Point d'entrée. Sur Android et iOS, démarre directement Expo Router.
 * Sur le web (aperçu navigateur uniquement), SQLite se charge dans un worker : on ouvre
 * les bases une première fois en asynchrone avant le premier appel synchrone.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- chargements conditionnels voulus */
import { Platform } from "react-native";

if (Platform.OS === "web") {
  const { openDatabaseAsync } = require("expo-sqlite") as typeof import("expo-sqlite");
  void Promise.all([openDatabaseAsync("ExpoSQLiteStorage"), openDatabaseAsync("commerce.db")]).then(() => {
    require("expo-router/entry");
  });
}

// Mode démonstration : uniquement si EXPO_PUBLIC_DEMO=1 au moment de la compilation.
if (process.env.EXPO_PUBLIC_DEMO === "1") {
  (globalThis as { seedDemo?: () => void }).seedDemo = () =>
    (require("./src/dev/demo") as typeof import("./src/dev/demo")).seedDemo();
}
if (Platform.OS !== "web") {
  require("expo-router/entry");
}
