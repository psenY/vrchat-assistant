<script setup>
import { computed } from 'vue';
import { setView } from '../store.js';

const props = defineProps({ view: { type: String, default: '' } });

// 2026-11-17 文案重写：原本写「该视图将在后续迭代中迁移至新 UI / 数据与接口不变」——
// 那是给开发者看的，用户读到只会困惑。改为说明「发生了什么 + 怎么办」。
//
// 注意：全站 23 个导航项都已实现，所以这个组件实际只在「URL 里写了不存在的视图名」时出现。
// 我第一版还按 labels 表区分了「已知视图」与「未知视图」两条文案，但 labels 里全是
// 已实现的视图 ⇒ 那条分支逻辑上不可达（自造死代码）。已删，只保留一条诚实说明。
const title = computed(() => props.view || '未知页面');
</script>

<template>
  <div>
    <!-- 2026-11-24：原来是无语义的 div，读屏在「不是有效页面」这个提示上按标题跳转跳不到 -->
    <h2 class="view-title">{{ title }}</h2>
    <div class="empty">
      <i class="pi pi-compass empty-icon" aria-hidden="true"></i>
      「{{ title }}」不是有效页面
      <small>链接可能过期，或 <code>#view=</code> 后面的名字拼错了。从左侧导航重新进入即可。</small>
    </div>
    <div class="ph-actions">
      <Button label="回到动态" icon="pi pi-bolt" size="small" @click="setView('feed')" />
    </div>
  </div>
</template>

<style scoped>
.ph-actions { display: flex; justify-content: center; margin-top: 14px; }
</style>
