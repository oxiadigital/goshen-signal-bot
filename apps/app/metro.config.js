// Metro configuration for Expo inside the npm-workspaces monorepo.
// Without this, Metro only looks in apps/app/node_modules and fails to resolve
// dependencies that npm hoists to the repository root, and it won't pick up
// changes in sibling workspace packages.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch the whole monorepo so hoisted modules and shared files are tracked.
config.watchFolders = [workspaceRoot];

// Look for modules in the app first, then in the hoisted workspace root.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Prevent resolving a dependency twice (e.g. two copies of react) when npm
// hoists some packages and nests others.
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
