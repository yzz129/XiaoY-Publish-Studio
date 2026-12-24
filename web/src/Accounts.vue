<script setup lang="ts">
import { computed } from 'vue'
import {
  UsersRound,
  Plus,
  PenLine,
  Trash2,
  ScanLine,
  RefreshCw,
  ExternalLink,
  X,
  MonitorUp,
  UserRound,
  CircleCheck,
} from 'lucide-vue-next'
import {
  home,
  desktop,
  byPt,
  worksTarget,
  newAccount,
  visit,
  act,
  api,
  isBusy,
  editor,
  format,
  notify,
  refresh,
  avatarUrl,
  type Account,
} from './model'
const groups = computed(() => home.platforms.filter((p) => p.goal || byPt(p.pt).length))
const supported = computed(() => groups.value.filter((p) => p.code).flatMap((p) => byPt(p.pt)))
const queue = computed(() => supported.value.filter((a) => !a.ready))
const edgeQueue = computed(() => (desktop ? [] : supported.value.filter((a) => !a.edge && !!a.nickname)))
const login = computed(() => home.login)
const current = computed(() => home.accounts.find((a) => a.id === login.value?.id))
const running = computed(() => !!login.value?.running)
const busy = computed(() => isBusy.value || running.value)
const phases: Record<string, string> = {
  opening: '打开窗口',
  waiting: '等待扫码',
  checking: '正在验证',
  syncing: '同步资料',
  stopping: '停止中',
}
function chooseEdge(a: Account) {
  const label = a.edge ? '默认浏览器' : '独立 Edge'
  if (
    !window.confirm(
      '将「' +
        a.name +
        '」的工坊浏览器切换至' +
        label +
        '？原登录资料会保留。切换后需重新验证同一个平台账号。'
    )
  )
    return
  act(async () => {
    await api('account-browser', { id: a.id, edge: !a.edge })
    await refresh()
    notify('已切换至' + label + '，请重新验证账号')
  })
}
function action(action: 'start' | 'stop' | 'focus' | 'connect-edge', accounts?: Account[]) {
  act(async () => {
    await api('login', { action, ids: accounts?.map((a) => a.id) })
    await refresh()
  })
}
function remove(a: Account) {
  if (!window.confirm('移除未使用的账号「' + a.name + '」？')) return
  act(async () => {
    await api('remove', { id: a.id })
    notify('已移除')
    await refresh()
  })
}
</script>
<template>
  <section class="panel board account-board">
    <div class="heading">
      <h2><UsersRound />账号管理</h2>
      <span
        >{{ home.accounts.length }} 个账号 ·
        {{ home.accounts.filter((a) => a.ready && (desktop || a.edge)).length }} 个已接入{{
          desktop ? '独立浏览器' : ' Edge'
        }}</span
      >
    </div>
    <div
      v-if="supported.length"
      class="scan-guide"
      :class="{ attention: login && ['partial', 'error'].includes(login.phase) }"
    >
      <img src="/art/agent-focused.png" alt="" />
      <div class="grow" role="status" aria-live="polite">
        <h3 v-if="running && login">
          第 {{ login.index }} / {{ login.total }} 个 · {{ current?.name }} · {{ phases[login.phase] }}
        </h3>
        <h3 v-else-if="login?.phase === 'partial' || login?.phase === 'error'">
          {{ current?.name }} · {{ login.phase === 'partial' ? '资料待补齐' : '请核对登录' }}
        </h3>
        <h3 v-else-if="queue.length">还有 {{ queue.length }} 个账号待登录</h3>
        <h3 v-else-if="edgeQueue.length">还有 {{ edgeQueue.length }} 个账号待连接 Edge</h3>
        <h3 v-else>账号已验证</h3>
        <p class="hint">
          {{
            login?.message ||
            (queue.length
              ? '扫码后请保留窗口，工坊会自动核对上传入口并同步昵称和头像。依次扫码时，成功后会关闭本次新开的登录窗口并打开下一个。'
              : '点击「同步资料」更新平台昵称和头像，手动修改的备注会保留。')
          }}
        </p>
      </div>
      <div class="scan-actions">
        <template v-if="running">
          <button
            class="plain"
            :disabled="isBusy || login?.phase === 'opening' || login?.phase === 'stopping'"
            @click="action('focus')"
          >
            <MonitorUp />显示窗口
          </button>
          <button class="link" :disabled="isBusy || login?.phase === 'stopping'" @click="action('stop')">
            <X />停止识别
          </button>
        </template>
        <template v-else>
          <button
            v-if="edgeQueue.length"
            class="plain"
            :disabled="isBusy"
            @click="action('connect-edge', edgeQueue)"
          >
            <ScanLine />依次连接 Edge · {{ edgeQueue.length }}
          </button>
          <button v-if="login" class="link" aria-label="关闭登录提示" @click="action('stop')"><X /></button>
          <button class="primary" v-if="queue.length" :disabled="isBusy" @click="action('start', queue)">
            <ScanLine />{{ queue.length > 1 ? '依次扫码' : '登录剩余账号' }}
          </button>
          <CircleCheck class="done" v-else-if="!login || login.phase === 'finished'" />
        </template>
      </div>
    </div>
    <p v-else class="hint">
      每个账号使用独立的浏览器资料。添加后点击「扫码登录」，昵称和头像会在登录后自动同步。
    </p>
    <article v-for="p in groups" :key="p.pt" class="group">
      <div class="line">
        <img :src="p.icon" alt="" />
        <h3>{{ p.pt }}</h3>
        <span>{{ byPt(p.pt).length }}{{ p.goal ? ' / ' + p.goal : ' 个' }}</span>
        <button class="add right" @click="newAccount(p.pt)"><Plus />添加账号</button>
      </div>
      <div
        v-for="a in byPt(p.pt)"
        class="account"
        :key="a.id"
        :class="{ scanning: running && login?.id === a.id }"
      >
        <div class="face">
          <img v-if="a.avatarAt" :src="avatarUrl(a)" :alt="(a.nickname || a.name) + '的头像'" />
          <UserRound v-else />
        </div>
        <div class="grow">
          <div class="account-name">
            <strong :title="a.name">{{ a.name }}</strong>
            <span
              v-if="p.code && desktop"
              class="browser-choice"
              title="此账号使用工坊自带浏览器及独立资料目录"
              >内置浏览器</span
            >
            <button
              v-else-if="p.code"
              class="browser-choice"
              :disabled="busy"
              :aria-label="a.name + (a.edge ? ' 切换到默认浏览器' : ' 切换到独立 Edge')"
              @click="chooseEdge(a)"
            >
              {{ a.edge ? 'Edge ✓' : '改用 Edge' }}
            </button>
            <button title="修改账号备注" :aria-label="'修改' + a.name + '的备注'" @click="editor = { ...a }">
              <PenLine />
            </button>
          </div>
          <small :title="a.nickname || ''">{{
            a.nickname && a.nickname !== a.name
              ? '平台昵称 · ' + a.nickname
              : a.synced
                ? '资料同步于 ' + format(a.synced)
                : a.checked
                  ? '上次检查 ' + format(a.checked)
                  : '尚未验证'
          }}</small>
        </div>
        <span class="tag" :class="{ verified: a.ready, queued: running && login?.id === a.id }">{{
          running && login?.id === a.id
            ? phases[login.phase]
            : a.ready
              ? '已验证'
              : p.code
                ? a.synced
                  ? '待验证'
                  : '待登录'
                : '手动管理'
        }}</span>
        <div class="account-actions">
          <button v-if="!a.ready && p.code" class="link" :disabled="busy" @click="action('start', [a])">
            <ScanLine />{{ a.synced ? '重新验证' : '扫码登录' }}
          </button>
          <button v-else class="link" :disabled="busy" @click="visit(a)"><ExternalLink />创作者中心</button>
          <button v-if="p.code && a.ready" class="link" :disabled="busy" @click="action('start', [a])">
            <RefreshCw />同步资料
          </button>
          <button
            v-if="p.code"
            class="link"
            :disabled="isBusy || (login?.running && login?.id === a.id)"
            @click="worksTarget = { id: a.id }"
          >
            查询与撤回
          </button>
          <button v-else class="link" :disabled="busy" @click="visit(a, 'works')">
            <ExternalLink />作品
          </button>
          <button v-if="!a.checked" title="移除空账号" class="remove" :disabled="busy" @click="remove(a)">
            <Trash2 />
          </button>
        </div>
      </div>
    </article>
  </section>
</template>
<style scoped>
.account-name .browser-choice {
  width: 73px;
  text-align: center;
  white-space: nowrap;
  flex: none;
  color: var(--ink);
  padding: 2px;
  line-height: 19px;
  border: 1px solid #bce4de;
  border-radius: 8px;
  background: #f0faf7;
  font-size: 13px;
}
.scan-guide,
.scan-actions,
.account-actions,
.account-name,
.face {
  display: flex;
  align-items: center;
}
.scan-guide {
  gap: 16px;
  margin: 16px 0 4px;
  padding: 14px 18px;
  border: 1px solid #bcebdc;
  background: var(--soft);
  border-radius: 14px;
}
.scan-guide.attention {
  background: #fff8ec;
  border-color: #f0dfb9;
}
.scan-guide > img {
  width: 66px;
  height: 66px;
  object-fit: contain;
}
.scan-guide .hint {
  margin: 4px 0 0;
  font-size: 15px;
  line-height: 1.55;
}
.scan-guide h3 {
  font-size: 19px;
  line-height: 1.5;
}
.scan-actions,
.account-actions {
  gap: 16px;
  flex-wrap: wrap;
}
.scan-actions .done {
  color: var(--acc);
  width: 30px;
  height: 30px;
}
.scan-guide .primary,
.scan-guide .plain {
  font-size: 17px;
  white-space: nowrap;
}
.account-board .account {
  border-radius: 14px;
  padding: 10px 15px;
  gap: 15px;
}
.account-board .account.scanning {
  border-color: #50bf9f;
  background: #f3fcf8;
}
.face {
  width: 44px;
  height: 44px;
  background: #f0f7fb;
  border: 1px solid var(--line);
  border-radius: 50%;
  justify-content: center;
  color: #7c96aa;
  overflow: hidden;
  flex-shrink: 0;
}
.face img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.account-name {
  gap: 8px;
}
.account-name strong {
  font: 18px/1.45 var(--title);
  min-width: 0;
}
.account-name button {
  flex-shrink: 0;
}
.account small {
  font-size: 14px;
  line-height: 1.5;
}
.account-actions .remove svg {
  width: 18px;
  color: var(--sub);
}
@media (max-width: 760px) {
  .scan-guide {
    flex-wrap: wrap;
    padding: 12px;
    gap: 10px;
  }
  .scan-guide > img {
    width: 45px;
    height: 45px;
  }
  .scan-guide .grow {
    min-width: calc(100% - 60px);
  }
  .scan-guide h3 {
    font-size: 16px;
  }
  .scan-guide .hint {
    font-size: 14px;
  }
  .scan-actions {
    margin-left: auto;
    gap: 10px;
  }
  .account-board .account {
    gap: 9px;
    padding: 11px;
  }
  .account-board .account .grow {
    min-width: 0;
  }
  .account-actions {
    width: 100%;
    gap: 9px 14px;
    justify-content: flex-end;
  }
  .account-actions button {
    font-size: 14px;
  }
  .account-actions .remove {
    margin-left: auto;
  }
  .account-name strong {
    font-size: 16px;
  }
  .face {
    width: 37px;
    height: 37px;
  }
}
</style>
