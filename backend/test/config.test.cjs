'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readConfig } = require('../config/index');
const base = { DB_HOST:'127.0.0.1', DB_NAME:'apex_sport', DB_USER:'test', DB_PASSWORD:'test-only', RESET_SECRET:'test-secret-longer-than-32-characters', DEMO_RESET_CODES:'true' };
test('Cấu hình cục bộ dùng MySQL trên máy và giữ tính năng demo của đồ án', () => {
  const config=readConfig(base);
  assert.equal(config.database.host,'127.0.0.1');assert.equal(config.database.port,3306);assert.equal(config.demoResetCodes,true);
  assert.equal(readConfig({...base,DEMO_RESET_CODES:'false'}).demoResetCodes,false);
});
test('Cấu hình thiếu, cổng sai, mã bí mật ngắn hoặc database ngoài máy bị từ chối', () => {
  assert.throws(()=>readConfig({...base,DB_PASSWORD:''}),/DB_PASSWORD/);
  assert.throws(()=>readConfig({...base,DB_PORT:'NaN'}),/DB_PORT/);
  assert.throws(()=>readConfig({...base,RESET_SECRET:'short'}),/RESET_SECRET/);
  assert.throws(()=>readConfig({...base,DB_HOST:'cloud.example.test'}),/MySQL trên máy/);
});
