/**
 * One codebase, two store apps:
 *   npx eas-cli build                         -> "Babysitter.com"          (families and fathers)
 *   APP_VARIANT=sitter npx eas-cli build      -> "Babysitter.com Sitters"  (babysitters 18+)
 * Both use the same data and the same website.
 */
module.exports = ({ config }) => {
  const sitter = process.env.APP_VARIANT === 'sitter';
  const plugins = [...(config.plugins ?? []), 'expo-notifications'];
  if (!sitter) return { ...config, plugins, extra: { ...config.extra, variant: 'main' } };
  return {
    ...config,
    plugins,
    name: 'Babysitter.com Sitters',
    slug: 'babysitter-sitters',
    scheme: 'babysitter-sitters',
    ios: { ...config.ios, bundleIdentifier: 'com.babysitter.sitters' },
    android: { ...config.android, package: 'com.babysitter.sitters' },
    extra: { ...config.extra, variant: 'sitter' },
  };
};
