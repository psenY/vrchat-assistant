// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import PlayersView from './PlayersView.vue';
import { get } from '../api.js';

vi.mock('../api.js', () => ({ get: vi.fn() }));
vi.mock('../store.js', () => ({ openUser: vi.fn(), openWorld: vi.fn(), copyText: vi.fn() }));
vi.mock('../toast.js', () => ({ toast: vi.fn() }));

const opts = { global: { stubs: { Button: { template: '<button type="button" />' }, Avatar: true, ProgressSpinner: true } } };

beforeEach(() => { get.mockReset(); });

describe('房间玩家的加载失败', () => {
  it('请求失败时不宣称「不在任何实例中」，而是显示失败原因', async () => {
    get.mockRejectedValueOnce(new Error('测试网络断开'));
    const w = mount(PlayersView, opts);
    await flushPromises();
    const text = w.text();
    expect(text).toContain('测试网络断开');
    expect(text, '加载失败不能被说成没有进入实例').not.toContain('当前不在任何 VRChat 实例中');
    w.unmount();
  });

  it('确实不在实例时才显示不在实例的说明', async () => {
    get.mockResolvedValueOnce({ inInstance: false, location: 'offline' });
    const w = mount(PlayersView, opts);
    await flushPromises();
    expect(w.text()).toContain('当前不在任何 VRChat 实例中');
    w.unmount();
  });
});
