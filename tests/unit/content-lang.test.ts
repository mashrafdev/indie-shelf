import assert from 'node:assert/strict';
import test from 'node:test';
import { contentLang, langForContent } from '../../src/lib/content-lang.ts';

test('contentLang detects the dominant script (#47)', () => {
  assert.equal(contentLang('Field Notes 01'), 'en');
  assert.equal(contentLang('Café Über notes'), 'en');
  assert.equal(contentLang('مدونة عربية'), 'ar');
  assert.equal(contentLang('لا تؤسس شركة جديدة'), 'ar');
  assert.equal(contentLang('مدونة عربية Field'), 'ar');
  assert.equal(contentLang('Field Notes مدونة'), 'en');
});

test('contentLang stays silent without a dominant script (#47)', () => {
  assert.equal(contentLang(''), undefined);
  assert.equal(contentLang('123 !!!'), undefined);
  assert.equal(contentLang('مدونة Field'), undefined);
  assert.equal(contentLang(null), undefined);
  assert.equal(contentLang(undefined), undefined);
});

test('langForContent only tags content that differs from the page (#47)', () => {
  assert.equal(langForContent('مدونة عربية', 'en'), 'ar');
  assert.equal(langForContent('Field Notes', 'ar'), 'en');
  assert.equal(langForContent('Field Notes', 'en'), undefined);
  assert.equal(langForContent('مدونة عربية', 'ar'), undefined);
  assert.equal(langForContent('123', 'ar'), undefined);
});
