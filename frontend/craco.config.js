const path = require("path");

function makeDevServerV5Compatible(devServerConfig) {
  const {
    https,
    onAfterSetupMiddleware,
    onBeforeSetupMiddleware,
    onListening,
    setupMiddlewares,
    ...compatibleConfig
  } = devServerConfig;

  compatibleConfig.server =
    typeof https === "object" ? { type: "https", options: https } : https ? "https" : "http";
  compatibleConfig.headers = {
    ...compatibleConfig.headers,
    "Cross-Origin-Resource-Policy": "same-origin",
  };

  compatibleConfig.setupMiddlewares = (middlewares, devServer) => {
    if (onBeforeSetupMiddleware) onBeforeSetupMiddleware(devServer);
    if (setupMiddlewares) return setupMiddlewares(middlewares, devServer);
    return middlewares;
  };

  compatibleConfig.onListening = (devServer) => {
    devServer.close ??= (callback) => devServer.stopCallback(callback);
    if (onListening) onListening(devServer);
    if (onAfterSetupMiddleware) onAfterSetupMiddleware(devServer);
  };

  return compatibleConfig;
}

module.exports = {
  eslint: {
    configure: {
      extends: ["plugin:react-hooks/recommended"],
      rules: {
        "react-hooks/rules-of-hooks": "error",
        "react-hooks/exhaustive-deps": "warn",
      },
    },
  },
  webpack: {
    alias: { "@": path.resolve(__dirname, "src") },
    configure: (webpackConfig) => {
      // html5-qrcode ships source maps that point to TypeScript files omitted
      // from its npm package. Skip only those maps; the warnings are unrelated
      // to our app code and do not affect the scanner at runtime.
      const sourceMapRule = webpackConfig.module.rules.find(
        (rule) => rule.enforce === "pre" && String(rule.loader || "").includes("source-map-loader"),
      );
      if (sourceMapRule) {
        const existingExcludes = Array.isArray(sourceMapRule.exclude)
          ? sourceMapRule.exclude
          : sourceMapRule.exclude
            ? [sourceMapRule.exclude]
            : [];
        sourceMapRule.exclude = [...existingExcludes, /node_modules[\\/]html5-qrcode[\\/]/];
      }

      webpackConfig.watchOptions = {
        ...webpackConfig.watchOptions,
        ignored: [
          "**/node_modules/**",
          "**/.git/**",
          "**/build/**",
          "**/dist/**",
          "**/coverage/**",
          "**/public/**",
        ],
      };
      return webpackConfig;
    },
  },
  devServer: (devServerConfig) => makeDevServerV5Compatible(devServerConfig),
};
