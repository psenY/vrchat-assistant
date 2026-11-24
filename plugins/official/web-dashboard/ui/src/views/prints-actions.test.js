// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import PrintsView from './PrintsView.vue';
import { get, post } from '../api.js';
import { confirm } from '../confirm.js';

vi.mock('../api.js', () => ({ get: vi.fn(), post: vi.fn(), imgUrl: (u) => u }));
vi.mock('../store.js', () => ({ openWorld: vi.fn() }));
vi.mock('../toast.js', () => ({ toast: vi.fn() }));
vi.mock('../confirm.js', () => ({ confirm: vi.fn() }));

beforeEach(() => { get.mockReset(); post.mockReset(); confirm.mockReset(); });

describe('相册与画廊的删除入口', () => {
  it('删除照片会调用删除接口，而不是抛「post is not defined」', async () => {
    get.mockResolvedValue({ prints: [{ printId: 'prnt_1', imageUrl: 'x', note: '示例' }], images: [] });
    post.mockResolvedValue({ ok: true });
    confirm.mockResolvedValue(true);
    const w = mount(PrintsView, {
      global: {
        stubs: {
          Button: { template: '<button type="button" />' },
          Dialog: true,
          ProgressSpinner: true,
          Teleport: true,
        },
      },
    });
    await flushPromises();
    const removeBtn = w.get('.pr-del');
    await removeBtn.trigger('click');
    await flushPromises();
    expect(post).toHaveBeenCalledWith('/api/dashboard/prints/remove', { printId: 'prnt_1' });
    w.unmount();
  });
});
