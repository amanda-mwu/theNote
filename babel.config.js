module.exports = (api) => {
  api.cache(true);
  // `@/` comes from tsconfig.json: Metro reads it by itself, Jest through jest-expo.
  return { presets: ['babel-preset-expo'] };
};
