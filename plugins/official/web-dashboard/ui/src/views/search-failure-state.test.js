// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import SearchView from './SearchView.vue';
import { get } from '../api.js';

vi.mock('../api.js', () => ({ get: vi.fn() }));
vi.mock('../store.js', () => ({ openUser: vi.fn(), openWorld: vi.fn(), openGroup: vi.fn() }));
vi.mock('../toast.js', () => ({ toast: vi.fn() }));
vi.mock('../utils.js', async () => {
  const actual = await vi.importActual('../utils.js');
  return actual;
});

beforeEach(() => { get.mockReset(); localStorage.clear(); });

describe('搜索失败与空结果', () => {
  it('搜索请求失败时说明是失败，而不是「没有找到匹配」', async () => {
    get.mockRejectedValueOnce(new Error('测试搜索失败'));
    const w = mount(SearchView, { global: { stubs: { Button: { template: '<button type="button" />' }, ProgressSpinner: true } } });
    await flushPromises();
    const input = w.get('input');
    await input.setValue('测试');
    await new Promise((r) => setTimeout(r, 600));
    await flushPromises();
    const text = w.text();
    expect(text).toContain('测试搜索失败');
    expect(text, '失败不能被说成没有匹配结果').not.toContain('没有找到匹配');
    w.unmount();
  });
});
