<template>
    <div class="simulation-toolbar" role="group" aria-label="仿真工具">
        <div class="toolbar-group">
            <span v-bootstrap-tooltip data-bs-placement="top" :data-bs-title="playbackControl.name">
                <button type="button" class="btn" :aria-label="playbackControl.name" @click="toggleRunning">
                    <img :src="playbackControl.icon" alt=""/>
                </button>
            </span>
            <span v-bootstrap-tooltip data-bs-placement="top" :data-bs-title="menus.stop.name">
                <button type="button" class="btn" :aria-label="menus.stop.name" :disabled="!canStop" @click="stop">
                    <img :src="menus.stop.icon" alt=""/>
                </button>
            </span>
            <span v-bootstrap-tooltip data-bs-placement="top" :data-bs-title="menus.reset.name">
                <button type="button" class="btn" :aria-label="menus.reset.name" :disabled="status !== 'stopped'" @click="reset">
                    <img :src="menus.reset.icon" alt=""/>
                </button>
            </span>
        </div>
        <div class="toolbar-group">
            <label class="speed-control" v-bootstrap-tooltip data-bs-placement="top" :data-bs-title="menus.speed.name">
                <img :src="menus.speed.icon" alt=""/>
                <input class="speed-box" type="range" :min="menus.speed.min" :max="menus.speed.max" :step="menus.speed.step"
                       :aria-label="menus.speed.name" :style="{ '--value-percent': speedPercent + '%' }"
                       :value="speed" :aria-valuetext="speed + ' 倍'" @input="changeSpeed"/>
                <span class="speed-value">{{ speed }}x</span>
            </label>
        </div>
        <div class="toolbar-group">
            <div class="simulation-clock" v-bootstrap-tooltip data-bs-placement="top" :data-bs-title="menus.clock.name">
                <img :src="menus.clock.icon" alt=""/>
                <span role="timer" :aria-label="menus.clock.name">{{ simulationTime }}</span>
            </div>
        </div>
    </div>
</template>

<script setup>
import {computed, onBeforeUnmount, ref} from 'vue'
import {createBootstrapTooltipDirective} from '../assets/bootstrap/tooltipController.js'
import {simulationToolBarMenus as menus} from '../config/canvasToolBarMenuData.js'

const vBootstrapTooltip = createBootstrapTooltipDirective()

const status = ref('idle')
const speed = ref(menus.speed.defaultValue)
const elapsedMilliseconds = ref(0)
let lastTick = 0
let timerId = null

const canStop = computed(() => status.value === 'running' || status.value === 'paused')
const playbackControl = computed(() => ({
    running: menus.pause,
    paused: menus.resume,
}[status.value] ?? menus.start))
const speedPercent = computed(() => 100 * (speed.value - menus.speed.min) / (menus.speed.max - menus.speed.min))
const simulationTime = computed(() => {
    const seconds = Math.floor(elapsedMilliseconds.value / 1000)
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(value => String(value).padStart(2, '0')).join(':')
})

function tick() {
    const now = performance.now()
    elapsedMilliseconds.value += (now - lastTick) * speed.value
    lastTick = now
}

function stopTimer() {
    if (timerId === null) return
    window.clearInterval(timerId)
    timerId = null
}

function toggleRunning() {
    if (status.value === 'running') {
        tick()
        stopTimer()
        status.value = 'paused'
        return
    }
    if (status.value === 'stopped') elapsedMilliseconds.value = 0
    lastTick = performance.now()
    status.value = 'running'
    timerId = window.setInterval(tick, 50)
}

function stop() {
    if (!canStop.value) return
    if (status.value === 'running') tick()
    stopTimer()
    status.value = 'stopped'
}

function reset() {
    if (status.value !== 'stopped') return
    elapsedMilliseconds.value = 0
    status.value = 'idle'
}

function changeSpeed(event) {
    if (status.value === 'running') tick()
    speed.value = event.target.valueAsNumber
}

onBeforeUnmount(stopTimer)
</script>

<style scoped>
.simulation-toolbar,
.toolbar-group {
    display: flex;
    align-items: center;
    flex-shrink: 0;
}

.simulation-toolbar { padding-left: 4px; color: #4b5563; font-variant-numeric: tabular-nums; }
.toolbar-group + .toolbar-group { margin-left: 8px; padding-left: 8px; border-left: 1px solid #c9d0d4; }
.toolbar-group img { display: block; width: 20px; height: 20px; flex-shrink: 0; -webkit-user-drag: none; }
.toolbar-group > span { display: inline-flex; }

.simulation-toolbar .btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px;
    border: 0;
    border-radius: 8px;
    background-color: #fefefe;
    cursor: pointer;
    transition: background-color 0.2s;
}

.simulation-toolbar .btn:not(:disabled):hover,
.simulation-clock:hover { background-color: #e8eaf0; }
.simulation-toolbar .btn:disabled { cursor: not-allowed; }
.btn:disabled img { opacity: 0.4; }
.btn:focus-visible { outline: 2px solid #2566fd; outline-offset: -1px; }
.speed-control,
.simulation-clock {
    display: flex;
    align-items: center;
    border-radius: 8px;
    transition: background-color 0.2s;
}
.speed-control {
    gap: 8px;
    padding: 4px 6px 4px 10px;
}
.speed-control:hover, .speed-control:has(:focus-visible) { background-color: #eef1f4; }
.speed-box {
    width: 100px;
    height: 4px;
    margin: 0;
    appearance: none;
    background: linear-gradient(to right, #1e5fc7 var(--value-percent), #d1dae3 var(--value-percent));
    border-radius: 2px;
    cursor: pointer;
    transition: opacity 0.2s;
}
.speed-box:hover { opacity: 0.9; }
.speed-box:focus-visible { outline: 2px solid #2566fd; outline-offset: 6px; }
.speed-box::-webkit-slider-thumb {
    appearance: none;
    width: 14px;
    height: 14px;
    background: #1e5fc7;
    border-radius: 50%;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
    transition: transform 0.2s, background-color 0.2s, box-shadow 0.2s;
}
.speed-box::-webkit-slider-thumb:hover { transform: scale(1.14); box-shadow: 0 2px 6px rgba(30, 95, 199, 0.3); }
.speed-box::-webkit-slider-thumb:active { transform: scale(0.86); background-color: #1551a8; }
.speed-box::-moz-range-thumb {
    width: 14px;
    height: 14px;
    background: #1e5fc7;
    border: none;
    border-radius: 50%;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
    transition: transform 0.2s, background-color 0.2s, box-shadow 0.2s;
}
.speed-box::-moz-range-thumb:hover { transform: scale(1.14); box-shadow: 0 2px 6px rgba(30, 95, 199, 0.3); }
.speed-box::-moz-range-thumb:active { transform: scale(0.86); background-color: #1551a8; }
.speed-value { min-width: 32px; color: #1e5fc7; text-align: right; font-size: 13px; font-weight: 600; }
.simulation-clock { gap: 2px; padding: 4px 6px; font-size: 13px; }
</style>
