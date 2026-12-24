// Mounted inside the existing widget-body or full-page container. Each host injects
// its own API (useCardTaro for the card, Taro for the landing page) and CDN assets.
import React, { useState, useRef, useEffect } from 'react'
import { Canvas, View, Text, Image } from '@tarojs/components'
import { useReady, useDidShow, useDidHide, useUnload } from '@tarojs/taro'
import { attachCard } from './card'
import './page.css'
import './gestures.css'
import hand from './swipe-hand.png'
import side from './swipe-side.png'
import up from './swipe-up.png'
const assets = { hand, side, up }
export function FrogStage({ api, trial = false, sky, poster, playSound, voices }) {
  const [hud, setHud] = useState({ phase: 'ready', metres: 0, stars: 0 })
  const [status, setStatus] = useState('loading')
  const [canQuery, setCanQuery] = useState(false)
  const [shown, setShown] = useState(true)
  const game = useRef(null),
    rect = useRef(null),
    kill = useRef(null),
    initialise = useRef(null)
  useReady(() => setCanQuery(true))
  useDidShow(() => {
    setShown(true)
    game.current?.show()
  })
  useDidHide(() => {
    setShown(false)
    game.current?.hide()
  })
  useUnload(() => kill.current?.())
  useEffect(() => {
    if (!api || !canQuery || !shown) return
    let cancelled = false,
      observer,
      timer,
      nonce = 0
    const clear = () => {
      clearTimeout(timer)
      observer?.disconnect?.()
      observer = null
    }
    const stop = () => {
      cancelled = true
      clear()
      game.current?.dispose()
      game.current = null
    }
    kill.current = stop
    function measure(attempt = 0) {
      if (cancelled) return
      const id = ++nonce
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (cancelled || id !== nonce) return
        if (attempt < 5) measure(attempt + 1)
        else {
          nonce++
          clear()
          setStatus('failed')
        }
      }, 350)
      const q = api.createSelectorQuery()
      q.select('#frog-track').fields({ node: true, rect: true, size: true })
      q.exec((rows) => {
        if (cancelled || nonce !== id) return
        const m = rows?.[0]
        if (!m?.node) return
        clearTimeout(timer)
        if (!(m.width > 0 && m.height > 0)) {
          timer = setTimeout(() => measure(), 1000)
          if (!observer && api.createIntersectionObserver) {
            try {
              observer = api.createIntersectionObserver({ thresholds: [0, 0.01] })
              observer.relativeToViewport()
              observer.observe('#frog-track', (e) => {
                if (e.intersectionRatio > 0) measure()
              })
            } catch {
              /* Optional host feature unavailable. */
            }
          }
          return
        }
        clear()
        rect.current = { width: m.width, height: m.height, top: m.top || 0, left: m.left || 0 }
        try {
          if (game.current) game.current.resize(rect.current)
          else
            game.current = attachCard({
              node: m.node,
              api,
              trial,
              viewport: rect.current,
              onState: setHud,
              sound: playSound,
              voices,
            })
          setStatus('ready')
        } catch (e) {
          console.warn('奶蛙小镇场景初始化失败', e)
          setStatus('failed')
        }
      })
    }
    initialise.current = () => {
      setStatus('loading')
      measure()
    }
    measure()
    return () => {
      cancelled = true
      clear()
    }
  }, [api, canQuery, shown, trial, playSound, voices])
  useEffect(() => () => kill.current?.(), [])
  const touch = (type, e) => {
    const pt = e.changedTouches?.[0] || e.touches?.[0]
    if (!pt || e.touches?.length > 1) {
      game.current?.touch('cancel')
      return
    }
    // Use the same coordinate space for the entire gesture on Android and iOS.
    game.current?.touch(
      type,
      pt.clientX ?? pt.pageX ?? pt.x,
      pt.clientY ?? pt.pageY ?? pt.y,
      pt.identifier ?? 0,
    )
  }
  const start = () => {
    if (status === 'failed') initialise.current?.()
    else if (status === 'ready') game.current?.input('start')
  }
  const playing = hud.phase === 'running'
  const done = hud.phase === 'over'
  // Preload under the cover. Never re-arm on resume, revival or a new run.
  const [introDone, setIntroDone] = useState(false)
  useEffect(() => {
    if (introDone || trial || hud.phase === 'ready') return
    if (!playing || !shown) {
      setIntroDone(true)
      return
    }
    const timer = setTimeout(() => setIntroDone(true), 2000)
    return () => clearTimeout(timer)
  }, [hud.phase, playing, shown, trial, introDone])
  return (
    <View className="milk-game">
      {sky ? <Image className="milk-sky" mode="aspectFill" src={sky} /> : null}
      <Canvas id="frog-track" type="webgl" className="milk-layer" disableScroll />
      {!trial && poster && hud.phase === 'ready' ? (
        <Image className="milk-layer" src={poster} mode="aspectFill" />
      ) : null}
      {hud.phase !== 'ready' || trial ? (
        <View className="milk-hud">
          <Text className="milk-label text-sm">
            {hud.metres} 米 ★ {hud.stars}
          </Text>
          {playing ? (
            <View key="pause" onClick={() => game.current?.input('pause')}>
              <Text className="milk-label text-sm">暂停</Text>
            </View>
          ) : (
            <Text key="best" className="milk-label text-sm">
              最高 {hud.best || 0}
            </Text>
          )}
        </View>
      ) : null}
      {!trial && !introDone ? (
        <View className={playing ? 'milk-hands milk-hands-show' : 'milk-hands'}>
          {['side', 'up', 'down'].map((axis) => (
            <View className="milk-swipe" key={axis}>
              <Image className={'milk-path milk-path-' + axis} src={axis === 'side' ? assets.side : assets.up} mode="scaleToFill" />
              <Image className={'milk-hand milk-hand-' + axis} src={assets.hand} mode="scaleToFill" />
            </View>
          ))}
        </View>
      ) : null}
      {playing && trial ? (
        <View className="milk-bottom">
          <View className="milk-actions">
            {['left', 'up', 'down', 'right'].map((a, i) => (
              <Text className="milk-label text-sm" key={a} onClick={() => game.current?.input(a)}>
                {['向左', '跳跃', '翻滚', '向右'][i]}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
      {playing && !trial ? (
        <View
          className="milk-surface"
          catchMove
          onTouchStart={(e) => touch('start', e)}
          onTouchMove={(e) => touch('move', e)}
          onTouchEnd={(e) => touch('end', e)}
          onTouchCancel={() => game.current?.touch('cancel')}
        />
      ) : null}
      {!playing ? (
        <View className="milk-bottom">
          {done ? (
            <Text className="milk-label text-sm">
              {hud.hint} · {hud.score} 分
            </Text>
          ) : trial ? (
            <Text className="milk-label text-sm">点按操作 · 无尽模式</Text>
          ) : null}
          <View className="milk-actions">
            {hud.canRevive ? (
              <View className="milk-revive" onClick={() => game.current?.input('revive')}>
                <Text className="milk-effect text-base">原地复活</Text>
                <Text className="milk-move text-xs">每局一次</Text>
              </View>
            ) : null}
            <View className={hud.canRevive ? 'milk-start milk-compact' : 'milk-start'} onClick={start}>
              <Text className="milk-go text-xl">
                {status === 'loading'
                  ? '正在加载'
                  : status === 'failed'
                    ? '点击重试'
                    : done
                      ? '再跑一局'
                      : hud.phase === 'paused'
                        ? '继续跑'
                        : '开始快跑'}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  )
}
