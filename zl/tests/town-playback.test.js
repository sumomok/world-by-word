import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { boardClock } from '../sandbox/town-motion.js'
import { fitHorizon } from '../sandbox/town-terrain.js'

test('沙盘动作按实时时间循环，暂停或后台时间不计，切换后按原姿态续播', () => {
  const clock = boardClock()
  assert.equal(clock.time, null)
  assert.equal(clock.tick(100), false)
  clock.play(true)
  assert.equal(clock.tick(500), true)
  assert.equal(clock.tick(515), false)
  assert.equal(clock.tick(534), true)
  assert.equal(clock.time, 0.034)
  clock.tick(42100)
  assert.equal(clock.time, 1.6)
  clock.play(false)
  assert.equal(clock.tick(43000), false)
  clock.play(true)
  clock.tick(61000)
  assert.equal(clock.time, 1.6)
  clock.tick(62000)
  assert.equal(clock.time, 2.6)
  clock.play(true)
  clock.tick(91000)
  assert.equal(clock.time, 2.6)
  clock.reset()
  assert.equal(clock.time, null)
  assert.equal(clock.playing, false)
})

test('竖屏和宽屏保持日月正圆，切换相机宽高比后亮部锚点不偏移', () => {
  const sky = new T.Texture({ width: 1536, height: 1024 })
  for (const [w, h] of [
    [320, 580],
    [2560, 920],
    [960, 640],
    [250, 1024],
    [2048, 1536],
  ]) {
    for (const [phase, x, y] of [
      ['night', 0.78, 0.165],
      ['dusk', 0.78, 0.18],
      ['day', 0.19, 0.21],
    ]) {
      fitHorizon(sky, phase, w, h)
      const center = new T.Vector2(x, 1 - y).applyMatrix3(sky.matrix)
      assert.ok(center.distanceTo(new T.Vector2(x, 1 - y)) < 1e-8)
      const horizontal = w / (sky.repeat.x * sky.image.width)
      const vertical = h / (sky.repeat.y * sky.image.height)
      assert.ok(Math.abs(horizontal - vertical) < 1e-7)
    }
  }
})

test('竖屏绘本留出侧边操作栏的位置，旋转回宽屏恢复光源构图', () => {
  const sky = new T.Texture({ width: 1920, height: 1280 })
  for (const [phase, x, r] of [
    ['day', 0.19, 41],
    ['dusk', 0.78, 55],
    ['night', 0.78, 29],
  ]) {
    sky.userData.orb = r * 1.25
    for (const [w, h] of [
      [350, 700],
      [320, 800],
      [430, 932],
      [1200, 800],
    ]) {
      fitHorizon(sky, phase, w, h)
      const center = ((x - sky.offset.x) * w) / sky.repeat.x
      const radius = (r * h) / 1024
      assert.ok(center - radius >= 63.99 && center + radius <= w - 63.99)
      assert.ok(sky.offset.x >= 0 && sky.offset.x + sky.repeat.x <= 1)
      if (w === 1200) assert.equal(center, w * x)
    }
  }
})
