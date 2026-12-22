<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive } from 'vue'
import Background from './components/Background.vue'
import TopBar from './components/TopBar.vue'
import TopToolbar from './components/TopToolbar.vue'
import WorkspaceLayout from './components/WorkspaceLayout.vue'
import BottomBar from './components/BottomBar.vue'
import Dialog from './components/Dialog.vue'
import { shortcutBindings } from './config/shortcuts.js'
import { installShortcuts, loadShortcutBindings, saveShortcutBindings } from './utils/shortcuts.js'

// 引用，获取组件实例对象
const workspaceRefs = shallowReactive(new Map())
let nextModelId = 1
const models = ref([{id: 1, name: '未命名1.fds'}])
const activeModelId = ref(1)
const workspaceLayoutRef = computed(() => workspaceRefs.get(activeModelId.value))
const activeControl = ref(null)

async function selectModel(id) {
  if (!models.value.some(model => model.id === id)) return
  activeModelId.value = id
  toolbarRef.value?.resetToSelect()
  await nextTick()
  workspaceLayoutRef.value?.handleControlChange(activeControl.value)
}

function createModel() {
  const id = ++nextModelId
  // 显示名称复用最小空缺编号，内部 ID 保持唯一。
  const usedNames = new Set(models.value.map(model => model.name))
  let number = 1
  while (usedNames.has(`未命名${number}.fds`)) number++
  models.value.push({id, name: `未命名${number}.fds`})
  selectModel(id)
}

function closeModel(id) {
  const index = models.value.findIndex(model => model.id === id)
  if (index < 0) return
  const wasActive = activeModelId.value === id
  models.value.splice(index, 1)
  workspaceRefs.delete(id)
  if (!models.value.length) createModel()
  else if (wasActive) selectModel(models.value[Math.min(index, models.value.length - 1)].id)
}
const toolbarRef = ref(null)

// 处理控件变化
const handleControlChange = (controlInfo) => {
  activeControl.value = controlInfo
  if (workspaceLayoutRef.value) {
    workspaceLayoutRef.value.handleControlChange(controlInfo)
  }
}

// 放置完成后重置为"选择"控件
const handlePlacementDone = () => {
  toolbarRef.value?.resetToSelect()
}

const undoCanvasEdit = () => workspaceLayoutRef.value?.undoCanvasEdit()

let componentClipboard = null
const shortcutCommands = {
  'copy-components': {
    when: event => workspaceLayoutRef.value?.canCopyComponents(event.target),
    run: () => { componentClipboard = workspaceLayoutRef.value.copyComponents() },
  },
  'paste-components': {
    when: event => componentClipboard && workspaceLayoutRef.value?.canPasteComponents(event.target),
    run: () => workspaceLayoutRef.value.pasteComponents(componentClipboard),
  },
  'select-all': {
    when: event => workspaceLayoutRef.value?.canSelectAll(event.target) ?? false,
    run: event => workspaceLayoutRef.value?.selectAll(event.target),
  },
  'undo-canvas-edit': undoCanvasEdit,
}
const activeShortcutBindings = ref(shortcutBindings)
const showSettings = ref(false)
const showShortcutSettings = ref(false)
const shortcutSaveError = ref('')
let uninstallShortcuts

function registerShortcuts() {
  uninstallShortcuts?.()
  uninstallShortcuts = installShortcuts(window, activeShortcutBindings.value, shortcutCommands)
}

function saveShortcutSettings(bindings) {
  try {
    activeShortcutBindings.value = saveShortcutBindings(window, bindings, shortcutBindings)
  } catch {
    shortcutSaveError.value = '无法保存快捷键设置，请重试。'
    return
  }
  registerShortcuts()
  showShortcutSettings.value = false
}

onMounted(() => {
  activeShortcutBindings.value = loadShortcutBindings(window, shortcutBindings)
  registerShortcuts()
})
onBeforeUnmount(() => uninstallShortcuts?.())

// 顶栏菜单动作派发
const handleMenuAction = (id) => {
  if (id === 'new-model') {
    createModel()
  } else if (id === 'settings') {
    showSettings.value = true
  } else if (id === 'shortcut-settings') {
    shortcutSaveError.value = ''
    showShortcutSettings.value = true
  }
}

const openShortcutSettings = () => {
  showSettings.value = false
  shortcutSaveError.value = ''
  showShortcutSettings.value = true
}
</script>

<template>
    <Background>
        <TopBar :models="models" :active-model-id="activeModelId" @select-model="selectModel" @close-model="closeModel" @menu-action="handleMenuAction"></TopBar>
        <TopToolbar ref="toolbarRef" @undo="undoCanvasEdit" @control-change="handleControlChange"/>
        <WorkspaceLayout v-for="model in models" :key="model.id"
                         :ref="el => el ? workspaceRefs.set(model.id, el) : workspaceRefs.delete(model.id)"
                         :placement-modifier="activeShortcutBindings['continuous-placement'].hold"
                         :active="model.id === activeModelId" @placement-done="model.id === activeModelId && handlePlacementDone()"/>
        <BottomBar></BottomBar>
        <Dialog v-if="showSettings" dialog-type="settings" title="设置" :default-width="440" :default-height="220"
                @close="showSettings = false">
            <div class="settings-list">
                <button type="button" class="settings-item" @click="openShortcutSettings">
                    <span class="settings-item-title">快捷键设置</span>
                    <span class="settings-item-description">查看并修改应用快捷键</span>
                    <span class="settings-item-arrow" aria-hidden="true">›</span>
                </button>
            </div>
            <template #footer>
                <button type="button" @click="showSettings = false">关闭</button>
            </template>
        </Dialog>
        <Dialog v-if="showShortcutSettings" dialog-type="shortcut-settings" :bindings="activeShortcutBindings" :save-error="shortcutSaveError"
                @close="showShortcutSettings = false" @save="saveShortcutSettings"/>
    </Background>
</template>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body,
#app {
  height: 100%;
  overflow: hidden;
  font-family: "Microsoft YaHei", system-ui, -apple-system, sans-serif;
}

.settings-list {
  padding: 12px 16px;
}

.settings-item {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  gap: 4px;
  padding: 12px 36px 12px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  background: #fff;
  text-align: left;
  cursor: pointer;
}

.settings-item:hover {
  border-color: #bfdbfe;
  background: #f8fbff;
}

.settings-item-title { color: #1f2937; font-size: 14px; }
.settings-item-description { color: #6b7280; font-size: 12px; }
.settings-item-arrow { position: absolute; top: 50%; right: 14px; transform: translateY(-50%); color: #6b7280; font-size: 22px; }

</style>
