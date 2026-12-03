const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

// Resolve the base before applying overrides: electron-builder's extends merge
// concatenates protocol arrays, which would claim the official app's scheme.
const base = yaml.load(fs.readFileSync(path.join(__dirname, 'electron-builder.yml'), 'utf8'));
module.exports = {
  ...base,
  appId: 'com.hicky1025.aionui.custom',
  productName: 'AionUi Custom',
  executableName: 'AionUi Custom',
  extraMetadata: { name: 'aionui-custom', productName: 'AionUi Custom' },
  protocols: [{ name: 'AionUi Custom Protocol', schemes: ['aionui-custom'] }],
  publish: null,
};
