const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const defaults = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (...args) => {
  const options = (await defaults?.(...args)) ?? {};
  return {
    ...options,
    transform: { ...options.transform, inlineRequires: !args[1]?.dev },
  };
};
module.exports = config;
