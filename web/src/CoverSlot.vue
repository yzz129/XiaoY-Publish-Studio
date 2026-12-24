<script setup lang="ts">
import { computed } from 'vue'
import { ImagePlus, X, ScanLine } from 'lucide-vue-next'
import { editingCopy, form, fromPicker, notify, addFiles, uploading } from './model'
const props = defineProps<{ wide?: boolean; player?: HTMLVideoElement | null }>()
const image = computed(() => (props.wide ? form.dy.horizontal : editingCopy.value.cover))
const id = props.wide ? 'cover-wide' : 'cover'
const name = computed(() =>
  props.wide
    ? '横版封面'
    : form.platform === '哔哩哔哩'
      ? '稿件封面'
      : form.kind === 'video'
        ? '竖版封面'
        : '作品封面'
)
function clear() {
  if (props.wide) form.dy.horizontal = ''
  else editingCopy.value.cover = ''
}
async function capture() {
  const v = props.player
  if (!v || !v.videoWidth || v.readyState < 2 || uploading.value)
    return notify('请先播放视频并暂停在要截取的画面')
  v.pause()
  const canvas = document.createElement('canvas')
  const ratio = props.wide ? 4 / 3 : form.platform === '哔哩哔哩' ? 16 / 9 : 3 / 4
  const w = Math.min(v.videoWidth, v.videoHeight * ratio),
    h = w / ratio
  canvas.width = Math.min(w, props.wide ? 1440 : 1080)
  canvas.height = Math.round(canvas.width / ratio)
  try {
    canvas
      .getContext('2d')!
      .drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95))
    if (!blob) throw Error()
    await addFiles(
      [new File([blob], name.value + '.jpg', { type: 'image/jpeg' })],
      props.wide ? 'horizontal' : true
    )
  } catch {
    notify('此画面无法截取，请上传图片')
  }
}
</script>
<template>
  <div class="cover-slot">
    <div>
      <strong>{{ name }}</strong
      ><small>{{
        wide
          ? '4:3 · 适用于横屏'
          : form.kind !== 'video'
            ? '选填 · 直发时核对预览'
            : form.platform === '哔哩哔哩'
              ? '16:9 · 横版截帧'
              : '3:4 · 适用于竖屏'
      }}</small>
      <button class="link" v-if="player" @click="capture"><ScanLine />截取当前帧</button>
    </div>
    <div class="cover-target">
      <label
        :for="id"
        class="cover-box"
        :class="{ land: wide || form.platform === '哔哩哔哩', bili: form.platform === '哔哩哔哩' }"
        :aria-label="'上传' + name"
        tabindex="0"
        @keydown.enter.prevent="($event.currentTarget as HTMLElement).click()"
      >
        <img v-if="image" :src="'/api/media?id=' + image" :alt="name" />
        <template v-else><ImagePlus />上传封面</template></label
      >
      <button v-if="image" @click="clear" class="cover-clear" :aria-label="'移除' + name"><X /></button>
    </div>
    <input
      :id="id"
      hidden
      type="file"
      accept="image/png,image/jpeg,image/webp"
      @change="fromPicker($event, wide ? 'horizontal' : true)"
    />
  </div>
</template>
