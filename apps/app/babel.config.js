module.exports = function (api) {
  api.assertVersion(7);
  // Babel requires an explicit cache policy. `true` caches the result forever,
  // which is what Expo's default template uses.
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};
