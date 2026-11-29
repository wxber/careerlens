// Must be the FIRST import of every integration test file (ES imports are hoisted, so this runs before the app reads env).
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'integration-test-secret';
delete process.env.UDEMY_CLIENT_ID; delete process.env.UDEMY_CLIENT_SECRET;
delete process.env.AI_PROVIDER; delete process.env.AI_API_KEY; delete process.env.AI_MODEL;
