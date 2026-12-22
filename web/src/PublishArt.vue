<script setup lang="ts">
import type { Kind } from './model'
defineProps<{ kind: Kind }>()
</script>
<template>
  <svg
    class="sticker"
    viewBox="0 0 260 122"
    fill="none"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <g stroke="#eca123" fill="#fff0a7" stroke-width="2.6">
      <path d="M23 56q2-6 6 0l3 5 6 1q6 1 2 5l-5 4 1 7q0 5-4 3l-7-4-5 3q-6 3-5-3l1-6-5-5q-3-4 2-5l7-1Z" />
      <path
        d="M237 63l4 6 7 1q3 1 0 4l-4 4 1 6q0 4-4 2l-5-3-6 3q-3 2-3-2l1-7-5-4q-2-3 1-4l7-1 3-5q1-3 3 0Z"
      />
    </g>
    <path d="M56 39l-7-5m16-3-4-9m14 5 1-8m139 20 9-7m-2 18 10-1" stroke="#ffcc52" stroke-width="4" />
    <g transform="rotate(-12 175 33)" stroke="#173550" stroke-width="3.5">
      <rect x="149" y="7" width="63" height="51" rx="10" fill="#98edd0" />
      <path d="M157 24v-5q0-5 6-5h6" stroke="white" stroke-width="4" />
      <path v-if="kind === 'article'" d="M168 25h26m-26 8h26m-26 8h16" />
      <path v-else-if="kind === 'photo'" d="M165 41l10-13 8 8 5-6 9 11Zm23-18h1" />
      <path v-else d="M175 24l14 9-14 8Z" fill="#fff6a9" />
    </g>
    <path
      d="M145 100q21-9 15-35q-4-17 5-16q9 1 7 19q-1 27-26 36Z"
      fill="#fff"
      stroke="#18364e"
      stroke-width="3.4"
    />
    <g transform="translate(33 8) scale(2.92) rotate(-7 24 26)" stroke="#18364e">
      <path
        d="M24 14c-1-4-5-6-7-4.5 0 3.4 2.8 5 7 4.5Zm0 0c1-4 5.5-5.7 8-3.5-.5 3.5-4 5-8 3.5Z"
        fill="#77e5b3"
        stroke-width="1.2"
      />
      <path
        d="M15.4 35.4h17.8a7.4 7.4 0 0 0 1.4-14.6 9.8 9.8 0 0 0-18.3-1.8 7.8 7.8 0 0 0-.9 16.4Z"
        fill="#fff"
        stroke-width="1.25"
      />
      <g stroke="none">
        <circle cx="19.8" cy="25" r="1.15" fill="#18364e" />
        <circle cx="30.2" cy="25" r="1.15" fill="#18364e" />
        <ellipse cx="16.8" cy="27.3" rx="2" ry="1.2" fill="#ffa7a3" />
        <ellipse cx="33.1" cy="27.3" rx="2" ry="1.2" fill="#ffa7a3" />
      </g>
      <path d="M23.3 26.4q1.8 3.3 3.5 0" stroke-width="1.1" />
    </g>
  </svg>
</template>
