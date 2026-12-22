<script setup lang="ts">
import { ref, computed } from 'vue'
import { UsersRound, Plus, PenLine, Trash2, ScanLine, ShieldCheck, ExternalLink } from 'lucide-vue-next'
import {
  home,
  byPt,
  newAccount,
  visit,
  act,
  api,
  isBusy,
  editor,
  format,
  notify,
  refresh,
  type Account,
} from './model'
const groups = computed(() => home.platforms.filter((p) => p.goal || byPt(p.pt).length))
const status = ref('')
function run(a: Account, op: string) {
  if (op === 'remove' && !window.confirm('移除未使用的账号「' + a.name + '」？')) return
  act(async () => {
    status.value = op === 'verify' ? '正在核对上传入口，请保持平台页面打开…' : '正在操作…'
    try {
      await api(op, { id: a.id })
      notify(op === 'verify' ? '已验证可用的上传入口' : '已移除')
      await refresh()
    } finally {
      status.value = ''
    }
  })
}
</script>
<template>
  <section class="panel board">
    <div class="heading">
      <h2><UsersRound />账号管理</h2>
      <span
        >{{ home.accounts.length }} 个账号 · {{ home.accounts.filter((a) => a.ready).length }} 个已验证</span
      >
    </div>
    <p class="hint">
      {{ status || '每个账号使用独立的浏览器资料。扫码后点击「验证登录」，确认可访问上传页。' }}
    </p>
    <article v-for="p in groups" :key="p.pt" class="group">
      <div class="line">
        <img :src="p.icon" alt="" />
        <h3>{{ p.pt }}</h3>
        <span>{{ byPt(p.pt).length }}{{ p.goal ? ' / ' + p.goal : ' 个' }}</span
        ><button class="add right" @click="newAccount(p.pt)"><Plus />添加账号</button>
      </div>
      <div class="account" v-for="a in byPt(p.pt)" :key="a.id">
        <div class="grow">
          {{ a.name }} <button title="修改账号名称" @click="editor = { ...a }"><PenLine /></button
          ><small>{{ a.checked ? '上次检查 ' + format(a.checked) : '尚未验证' }}</small>
        </div>
        <span class="tag" :class="{ verified: a.ready }">{{
          a.ready ? '已验证' : p.code ? '待登录' : '手动管理'
        }}</span>
        <button class="link" :disabled="isBusy" @click="visit(a)">
          <ScanLine />{{ a.ready ? '创作者中心' : '扫码登录' }}
        </button>
        <button v-if="p.code" class="link" :disabled="isBusy" @click="run(a, 'verify')">
          <ShieldCheck />验证登录
        </button>
        <button class="link" :disabled="isBusy" @click="visit(a, 'works')"><ExternalLink />作品</button>
        <button v-if="!a.checked" title="移除空账号" :disabled="isBusy" @click="run(a, 'remove')">
          <Trash2 />
        </button>
      </div>
    </article>
  </section>
</template>
