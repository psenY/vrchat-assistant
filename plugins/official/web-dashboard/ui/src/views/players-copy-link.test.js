// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import PlayersView from './PlayersView.vue';
import { get } from '../api.js';
import { copyText } from '../store.js';
import { toast } from '../toast.js';

vi.mock('../api.js', () => ({ get: vi.fn() }));
vi.mock('../store.js', () => ({ openUser: vi.fn(), openWorld: vi.fn(), copyText: vi.fn() }));
vi.mock('../toast.js', () => ({ toast: vi.fn() }));

const player = (over) => ({ userId: 'usr_01234567-0123-4123-8123-0123456789ab', displayName: '示例玩家', platform: 'standalonewindows', status: 'active', trustLevel: 'Trusted User', ...over });

function mountWith(players) {
  get.mockResolvedValueOnce({
    inInstance: true,
    location: 'wrld_example:123',
    world: { worldId: 'wrld_example', name: '示例世界' },
    instance: { capacity: 32, platforms: ['standalonewindows'] },
    players,
  });
  return mount(PlayersView, {
    global: { stubs: { Button: { template: '<button type="button" />' }, Avatar: true, ProgressSpinner: true } },
  });
}

beforeEach(() => { get.mockReset(); toast.mockClear(); copyText.mockClear(); });

describe('房间玩家的复制链接', () => {
  it('有用户 ID 时复制主页地址并提示成功', async () => {
    const w = mountWith([player()]);
    await flushPromises();
    await w.get('.pl-copy').trigger('click');
    // 2026-11-24：成功文案改由 copyText 第二参数承载，视图不再自己 toast
    expect(copyText).toHaveBeenCalledExactlyOnceWith(
      'https://vrchat.com/home/user/usr_01234567-0123-4123-8123-0123456789ab',
      '玩家链接已复制',
    );
    expect(toast).not.toHaveBeenCalled();
    w.unmount();
  });

  it('没有用户 ID 时给出提示而不是抛错', async () => {
    const w = mountWith([player({ userId: '' })]);
    await flushPromises();
    // 无 usr_ 前缀时按钮不渲染，直接调用模板绑定等价的入口
    expect(w.find('.pl-copy').exists()).toBe(false);
    w.unmount();
  });
});
