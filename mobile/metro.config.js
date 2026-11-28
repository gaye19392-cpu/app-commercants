// Configuration Metro : ajoute .wasm pour expo-sqlite sur le web (aperçu navigateur).
// Sans effet sur Android et iOS.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("wasm");
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  // SQLite web utilise SharedArrayBuffer : isolation d'origine requise.
  res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  return middleware(req, res, next);
};

module.exports = config;
