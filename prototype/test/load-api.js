// Loads api/nw.js with @vercel/blob swapped for the in-memory mock.
const path = require('path');
const mock = require('./mock-blob');
const apiDir = path.join(__dirname, '..', 'api');
const real = require.resolve('@vercel/blob', { paths: [apiDir] });
require.cache[real] = { id: real, filename: real, loaded: true, exports: mock };
module.exports = function loadApi() {
  const file = require.resolve(path.join(apiDir, 'nw.js'));
  delete require.cache[file];
  return { handler: require(file), blob: mock };
};
