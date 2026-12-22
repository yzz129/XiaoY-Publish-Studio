<script setup lang="ts">
import { computed } from 'vue'
import { ChevronDown } from 'lucide-vue-next'
import { channels, checklist, blankSettings } from '../shared/channels.js'
import { form, icon } from './model'
defineProps<{ expanded: boolean }>()
defineEmits<{ toggle: [] }>()
const pt = computed(() => form.platform as keyof typeof form.channels)
const o = computed(() => form.channels[pt.value])
const video = computed(() => form.kind === 'video')
const fields = computed(
  () =>
    checklist(pt.value, form.kind) as {
      key: keyof ReturnType<typeof blankSettings>
      name: string
      hint?: string
      choices?: string[]
    }[]
)
const sourceRequired = computed(() => o.value.copyright === '转载' || o.value.statement === 'repost')
function updateType() {
  if (o.value.copyright === '转载' && o.value.statement === 'none') o.value.statement = 'repost'
  if (o.value.copyright !== '转载' && o.value.statement === 'repost') o.value.statement = 'none'
}
</script>
<template>
  <section class="channel-fields" id="platform-fields" v-if="o">
    <div class="heading">
      <h2><img :src="icon(pt)" alt="" />{{ channels[pt].short }}发布选项</h2>
      <button class="link" :aria-expanded="expanded" @click="$emit('toggle')">
        {{ expanded ? '收起' : '展开更多' }}<ChevronDown />
      </button>
    </div>
    <div class="edit-grid channel-core" v-if="pt !== '哔哩哔哩' || form.kind !== 'photo'">
      <template v-if="pt === '小红书'">
        <label for="xhs-collection">笔记合集</label>
        <input
          id="xhs-collection"
          placeholder="已有合集的完整名称"
          maxlength="80"
          v-model.trim="o.collection"
        />
        <label for="xhs-scope">笔记可见</label>
        <select id="xhs-scope" v-model="o.visibility">
          <option value="">平台默认</option>
          <option>公开</option>
          <option>仅互相关注的好友可见</option>
          <option>仅自己可见</option>
        </select>
      </template>
      <template v-if="pt === '哔哩哔哩' && form.kind !== 'photo'">
        <b>稿件类型</b>
        <div class="radios">
          <label class="check" v-for="v of ['', '自制', '转载']"
            ><input type="radio" name="copyright" :value="v" v-model="o.copyright" @change="updateType" />{{
              v || '在 B 站选择'
            }}</label
          >
        </div>
        <template v-if="sourceRequired"
          ><label for="bili-source">转载来源 <em>*</em></label
          ><input
            id="bili-source"
            v-model.trim="o.source"
            maxlength="500"
            placeholder="原作者及原作品链接，投稿时请核对授权"
        /></template>
        <label for="bili">投稿分区</label
        ><input
          list="bili-areas"
          id="bili"
          v-model.trim="o.category"
          maxlength="40"
          placeholder="选择或输入准确分区，留空在 B 站选择"
        />
        <datalist id="bili-areas">
          <option
            v-for="v of [
              '音乐',
              '动画',
              '游戏',
              '知识',
              '科技',
              '生活',
              '影视',
              '娱乐',
              '美食',
              '舞蹈',
              '运动',
              '动物圈',
              '鬼畜',
            ]"
            :value="v"
          />
        </datalist>
      </template>
      <template v-if="pt === '快手'">
        <label for="ks-scope">谁可以看</label>
        <select id="ks-scope" v-model="o.visibility">
          <option value="">平台默认</option>
          <option>公开</option>
          <option>好友可见</option>
          <option>仅自己可见</option>
        </select>
        <template v-if="video">
          <b>下载权限</b>
          <div class="radios">
            <label class="check"><input type="checkbox" v-model="o.noDownload" />禁止下载此作品</label>
          </div>
          <label for="ks-product">挂载商品</label
          ><input
            id="ks-product"
            maxlength="200"
            v-model.trim="o.product"
            placeholder="输入快手货架商品的完整名称"
          />
        </template>
      </template>
    </div>
    <p class="hint" v-if="pt === '哔哩哔哩' && form.kind === 'photo'">
      将打开 B 站动态页。请从任务详情复制文案、下载图片，在动态编辑器中排版并发布。
    </p>
    <p class="hint" v-else-if="!video">
      图文和长文需要在平台核对排版、配图与声明并完成发布。未找到对应编辑器时可从任务详情复制文案、下载素材。
    </p>
    <p class="hint" v-else-if="pt === '小红书'">
      尝试填写标题、正文、话题、声明、合集和可见范围。请在小红书核对封面与设置后发布。
    </p>
    <p class="hint" v-else-if="pt === '哔哩哔哩'">
      转载稿件、未指定稿件类型或分区时，将停在 B 站投稿页。填写来源后仍需在平台核对。
    </p>
    <p class="hint" v-else>
      商品按完整名称匹配。禁止下载和商品设置无法确认时会停止提交。指定可见范围时会尝试预选，需手动确认。
    </p>
    <div v-if="expanded" class="more-dy" id="channel-more">
      <h3>在{{ channels[pt].short }}页面选择</h3>
      <p class="hint">填写后会生成待确认清单，等你在平台核对并提交。可用选项以该账号页面为准。</p>
      <div class="extra-grid">
        <template v-for="f of fields" :key="f.key">
          <label v-if="f.key !== 'visibility'"
            >{{ f.name }}
            <select v-if="f.choices" v-model="o[f.key]">
              <option value="">平台默认</option>
              <option v-for="choice of f.choices">{{ choice }}</option>
            </select>
            <input
              v-else
              :id="'ch-' + f.key"
              :maxlength="f.key === 'note' ? 500 : 200"
              v-model="o[f.key]"
              :placeholder="f.hint"
            />
          </label>
        </template>
      </div>
    </div>
  </section>
</template>
