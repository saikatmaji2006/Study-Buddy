# Contributing

1. Fork the repository and create a focused feature or fix branch.
2. Install Node.js using the version in `.nvmrc`, then run `npm run install:all`.
3. Use the local setup in the README. Keep credentials and generated files out of commits.
4. Run `npm test` and `npm run build`. For changes to APIs, run the isolated academic integration suite described in the benchmark README.
5. Open a pull request with the problem, implementation, tests, and any configuration or migration required.

Keep production service credentials out of test runs. Use synthetic data and the dedicated benchmark instances for load testing.
