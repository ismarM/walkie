// The session launcher owns the API origin. SDK 58's development virtual env
// merges .env over process.env, which otherwise resurrects a dead tunnel URL.
// Inline only this value before Expo rewrites public variables to its HMR module.
module.exports = function (api) {
  // Only Metro bundles need this override. Node/Jest callers retain their normal
  // runtime environment (screen tests deliberately vary it between cases).
  const isMetro = api.caller(caller => caller?.bundler === 'metro');
  const apiUrl = api.cache.using(() => process.env.EXPO_PUBLIC_API_URL ?? '');
  return {
    presets: ['babel-preset-expo'],
    plugins: isMetro ? [function sessionApiOrigin({types: t}) {
      return {visitor: {MemberExpression(path) {
        const {node} = path;
        if (node.computed || !t.isIdentifier(node.property, {name: 'EXPO_PUBLIC_API_URL'}) ||
            !t.isMemberExpression(node.object) || node.object.computed ||
            !t.isIdentifier(node.object.object, {name: 'process'}) ||
            !t.isIdentifier(node.object.property, {name: 'env'})) return;
        // Never rewrite writes; application consumers only read this configuration.
        if (t.isAssignmentExpression(path.parent) && path.parent.left === node) return;
        path.replaceWith(apiUrl ? t.stringLiteral(apiUrl) : t.unaryExpression('void', t.numericLiteral(0)));
      }}};
    }] : [],
  };
};
