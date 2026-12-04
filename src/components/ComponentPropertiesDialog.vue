<template>
    <Dialog dialog-type="component-properties" :title="getComponentLabel(item) + (isDirty ? ' *' : '')" :icon="item.icon"
                    :default-width="1040" :default-height="460" @close="requestClose()" @keydown="blurFieldOnEscape">
        <div class="component-properties-tabs" role="tablist" aria-label="组件属性">
            <button v-for="(tab, index) in tabs" :key="tab.id" :id="`${tabGroup}-${tab.id}-tab`"
                    class="component-properties-tab" type="button" role="tab"
                    :tabindex="activeTab === tab.id ? 0 : -1" :aria-selected="activeTab === tab.id"
                    :aria-controls="`${tabGroup}-${tab.id}-panel`"
                    @click="activeTab = tab.id" @keydown="moveTabFocus($event, index)">{{ tab.label }}</button>
        </div>
        <div v-show="activeTab === 'basic'" :id="`${tabGroup}-basic-panel`" class="component-properties-page"
             role="tabpanel" :aria-labelledby="`${tabGroup}-basic-tab`" tabindex="0">
            <div class="process-properties" :class="{'component-properties-form': !isAgvConfiguration}">
                <div class="prop-section">
                    <!--  输入控件  -->
                    <div v-if="item.type === 'systemInput'" class="input-settings" :key="item.id">
                        <div class="section-title" >工件属性</div>
                        <div class="prop-row input-property-row">
                            <label class="prop-key" for="input-type">输入类型</label>
                            <div class="input-type-control">
                                <select id="input-type" class="property-input" :value="inputProperties.inputType"
                                        @change="handleInputPropertyChange('inputType', $event)">
                                    <option v-for="type in INPUT_ENTITY_TYPES" :key="type" :value="type">{{ type }}</option>
                                </select>
                            </div>
                        </div>
                        <div class="prop-row input-property-row input-rule-row">
                            <label class="prop-key" for="input-rules">输入规则</label>
                            <select id="input-rules" name="inputRules" class="property-input" :value="inputProperties.inputRuleMode"
                                    @change="handleInputPropertyChange('inputRuleMode', $event)">
                                <option value="default">默认方式</option>
                                <option value="order-form">订单表</option>
                                <option value="data-input">数据输入</option>
                                <option value="custom-method">自定义方法</option>
                            </select>
                            <button class="btn" type="button" aria-label="编辑输入规则"
                                    @click="emit('open-dialog', {itemId: item.id, dialogType: 'input-rule'})">
                                <img src="/src/assets/icons/edit.svg" alt="编辑" class="btn-img">
                            </button>
                        </div>
                        <div class="prop-row input-property-row">
                            <label class="prop-key" for="generation-interval">工件产生间隔</label>
                            <input id="generation-interval" class="property-input" type="text" placeholder="分:秒"
                                   title="格式：dd:hh:mm:ss.ms"
                                   :value="formatGenerationInterval(inputProperties.generationInterval)"
                                   @change="handleGenerationIntervalChange" @blur="handleGenerationIntervalChange"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                        </div>
                        <div class="prop-row input-property-row">
                            <label class="prop-key" for="first-generation-time">首次产生时间</label>
                            <input id="first-generation-time" class="property-input" type="number" min="0" step="0.01"
                                   :value="inputProperties.firstGenerationTime"
                                   @change="handleInputPropertyChange('firstGenerationTime', $event)"
                                   @blur="handleInputPropertyChange('firstGenerationTime', $event)"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">秒</span>
                        </div>
                        <div class="prop-row input-property-row">
                            <label class="prop-key" for="max-output-count">最大输出个数</label>
                            <input id="max-output-count" class="property-input" type="number" min="0" step="1"
                                   :value="inputProperties.maxOutputCount"
                                   @change="handleInputPropertyChange('maxOutputCount', $event)"
                                   @blur="handleInputPropertyChange('maxOutputCount', $event)"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">个</span>
                        </div>
                        <div class="prop-row input-property-row input-close-row">
                            <label class="prop-key" for="input-close-time">入口关闭时间</label>
                            <input id="input-close-time" class="property-input" type="number" min="0" step="0.01"
                                   :value="inputProperties.inputCloseTime" :disabled="!inputProperties.inputCloseEnabled"
                                   @change="handleInputPropertyChange('inputCloseTime', $event)"
                                   @blur="handleInputPropertyChange('inputCloseTime', $event)"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">秒</span>
                            <label class="input-close-toggle">
                                <input type="checkbox" :checked="inputProperties.inputCloseEnabled"
                                       @change="handleInputPropertyChange('inputCloseEnabled', $event)"/>
                                启用
                            </label>
                        </div>
                        <div class="prop-row input-property-row workpiece-display-row">
                            <span id="workpiece-display-label" class="prop-key">工件展示方式</span>
                            <div class="workpiece-display-options" role="radiogroup" aria-labelledby="workpiece-display-label">
                                <label v-for="option in workpieceDisplayOptions" :key="option.value" class="square-radio-label">
                                    <input type="radio" class="square-radio" :name="`workpiece-display-${item.id}`"
                                           :value="option.value" :checked="inputProperties.workpieceDisplayMode === option.value"
                                           @change="emit('edit-basic', {id: item.id, workpieceDisplayMode: option.value})"/>
                                    {{ option.label }}
                                </label>
                            </div>
                        </div>
                    </div>
                    <!-- 设备 -->
                    <div v-if="item.type === 'workstation'" class="input-settings" :key="item.id" >
                        <div class="section-title" >设备属性</div>
                        <div v-for="property in workstationTimeProperties" :key="property.field" class="prop-row input-property-row">
                            <label class="prop-key" :for="`workstation-${property.field}`">{{ property.label }}</label>
                            <input :id="`workstation-${property.field}`" class="property-input" type="text"
                                   placeholder="dd:hh:mm:ss.ms" title="定值，格式：dd:hh:mm:ss.ms（可省略前面的时间段）"
                                   :value="formatGenerationInterval(workstationProperties[property.field])"
                                   @change="handleWorkstationTimeChange(property.field, $event)"
                                   @blur="handleWorkstationTimeChange(property.field, $event)"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                        </div>
                    </div>
                    <!-- 加工站 -->
                    <div v-if="item.type === 'parallelWorkstation'" class="input-settings" :key="item.id">
                        <div class="section-title">加工站属性</div>
                        <div class="prop-row input-property-row">
                            <label class="prop-key" for="parallel-equipment-count">设备数量</label>
                            <input id="parallel-equipment-count" class="property-input" type="number" min="1" step="1"
                                   :value="parallelWorkstationProperties.equipmentCount"
                                   @change="handleEquipmentCountChange" @blur="handleEquipmentCountChange"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">个</span>
                        </div>
                        <div v-for="property in workstationTimeProperties" :key="property.field" class="prop-row input-property-row">
                            <label class="prop-key" :for="`parallel-${property.field}`">{{ property.label }}</label>
                            <input :id="`parallel-${property.field}`" class="property-input" type="text"
                                   placeholder="dd:hh:mm:ss.ms" title="定值，格式：dd:hh:mm:ss.ms（可省略前面的时间段）"
                                   :value="formatGenerationInterval(parallelWorkstationProperties[property.field])"
                                   @change="handleWorkstationTimeChange(property.field, $event)"
                                   @blur="handleWorkstationTimeChange(property.field, $event)"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                        </div>
                    </div>
                    <!-- 装配站 -->
                    <div v-if="item.type === 'assemblyWorkstation'" class="input-settings" :key="item.id">
                        <div class="section-title">装配站属性</div>
                        <div class="prop-row input-property-row">
                            <label class="prop-key" for="assembly-unit-count">单元数量</label>
                            <input id="assembly-unit-count" class="property-input" type="number" min="1" step="1"
                                   :value="assemblyUnitCount" title="同时可用于装配的单元数量"
                                   @change="handleAssemblyUnitCountChange" @blur="handleAssemblyUnitCountChange"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">个</span>
                        </div>
                        <div class="prop-row assembly-mode-row">
                            <span id="assembly-mode-label" class="prop-key">装配模式</span>
                            <div class="workpiece-display-options" role="radiogroup" aria-labelledby="assembly-mode-label">
                                <label v-for="mode in ASSEMBLY_MODES" :key="mode.value" class="square-radio-label">
                                    <input type="radio" class="square-radio" name="assembly-mode"
                                           :checked="assemblyMode === mode.value"
                                           @click="selectAssemblyMode(mode.value)"/>
                                    {{ mode.label }}
                                </label>
                            </div>
                        </div>
                        <div class="assembly-table-container">
                            <table class="assembly-table" aria-label="装配件/容器清单" @keydown.esc.stop="selectAssemblyRow(null)">
                                <thead><tr><th scope="col">序号</th><th scope="col">装配件/容器类型</th><th scope="col">打包类型</th></tr></thead>
                                <tbody>
                                    <tr v-for="(recipe, index) in assemblyRecipes" :key="index"
                                        :class="{selected: selectedAssemblyRow === index}"
                                        :aria-selected="selectedAssemblyRow === index" tabindex="0"
                                        @click="selectAssemblyRow(index)"
                                        @keydown.enter.prevent="selectAssemblyRow(index)" @keydown.space.prevent="selectAssemblyRow(index)">
                                        <th scope="row">{{ index + 1 }}</th>
                                        <td :title="recipe.productType">{{ recipe.productType }}</td>
                                        <td :title="getAssemblyPackingType(recipe, assemblyMode)">{{ getAssemblyPackingType(recipe, assemblyMode) }}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <div class="assembly-actions">
                            <button type="button" @click="openAssemblyRecipe(null)">增加行</button>
                            <button type="button" :disabled="selectedAssemblyRow === null" @click="deleteAssemblyRecipe">删除行</button>
                            <button type="button" :disabled="selectedAssemblyRow === null" @click="openAssemblyRecipe(selectedAssemblyRow)">编辑行</button>
                        </div>
                    </div>
                    <!-- 拆卸站 -->
                    <div v-if="item.type === 'disassemblyWorkstation'" class="input-settings" :key="item.id">
                        <div class="section-title">拆卸站属性</div>
                        <div class="prop-row input-property-row">
                            <label class="prop-key" for="disassembly-unit-count">单元数量</label>
                            <input id="disassembly-unit-count" class="property-input" type="number" min="1" step="1"
                                   :value="disassemblyUnitCount" title="同时可用于拆卸的单元数量"
                                   @change="handleDisassemblyUnitCountChange" @blur="handleDisassemblyUnitCountChange"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">个</span>
                        </div>
                        <div class="prop-row assembly-mode-row">
                            <span id="disassembly-mode-label" class="prop-key">拆卸模式</span>
                            <div class="workpiece-display-options" role="radiogroup" aria-labelledby="disassembly-mode-label">
                                <label v-for="mode in DISASSEMBLY_MODES" :key="mode.value" class="square-radio-label">
                                    <input type="radio" class="square-radio" name="disassembly-mode"
                                           :checked="disassemblyMode === mode.value"
                                           @change="emit('edit-basic', {id: item.id, disassemblyMode: mode.value})"/>
                                    {{ mode.label }}
                                </label>
                            </div>
                        </div>
                        <p v-if="disassemblyMode === 'container'" class="disassembly-hint">容器到站即卸载，无需配置 BOM。</p>
                        <div class="assembly-table-container">
                            <table class="assembly-table" aria-label="拆卸站装配件/容器清单" @keydown.esc.stop="selectDisassemblyRow(null)">
                                <thead><tr><th scope="col">序号</th><th scope="col">装配件/容器类型</th><th scope="col">名称</th></tr></thead>
                                <tbody>
                                    <tr v-for="(recipe, index) in disassemblyRecipes" :key="index"
                                        :class="{selected: selectedDisassemblyRow === index}"
                                        :aria-selected="selectedDisassemblyRow === index" tabindex="0"
                                        @click="selectDisassemblyRow(index)"
                                        @keydown.enter.prevent="selectDisassemblyRow(index)" @keydown.space.prevent="selectDisassemblyRow(index)">
                                        <th scope="row">{{ index + 1 }}</th>
                                        <td :title="recipe.productType">{{ recipe.productType }}</td>
                                        <td :title="recipe.name">{{ recipe.name }}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <div class="assembly-actions">
                            <button type="button" @click="openDisassemblyRecipe(null)">增加行</button>
                            <button type="button" :disabled="selectedDisassemblyRow === null" @click="deleteDisassemblyRecipe">删除行</button>
                            <button type="button" :disabled="selectedDisassemblyRow === null" @click="openDisassemblyRecipe(selectedDisassemblyRow)">编辑行</button>
                        </div>
                    </div>
                    <!-- 缓冲区 -->
                    <div v-if="item.type === 'buffer'" class="input-settings" :key="item.id">
                        <div class="section-title">缓冲区属性</div>
                        <div class="prop-row input-property-row buffer-property-row">
                            <label class="prop-key" for="buffer-capacity">缓冲区最大容量</label>
                            <input id="buffer-capacity" class="property-input" type="number" min="-1" step="1"
                                   :value="bufferCapacity" title="-1 表示无限容量；其余请输入正整数。在途工件也占用容量。"
                                   @change="handleBufferPropertyChange('bufferCapacity', $event)"
                                   @blur="handleBufferPropertyChange('bufferCapacity', $event)"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">个</span>
                        </div>
                        <div class="prop-row input-property-row buffer-property-row">
                            <label class="prop-key" for="buffer-minimum-stay">最短停留时间</label>
                            <input id="buffer-minimum-stay" class="property-input" type="text"
                                   :value="formatGenerationInterval(minimumStayTime)"
                                   title="定值，格式：dd:hh:mm:ss.ms，到站后开始计时"
                                   @change="handleBufferPropertyChange('minimumStayTime', $event)"
                                   @blur="handleBufferPropertyChange('minimumStayTime', $event)"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                        </div>
                    </div>
                    <!-- AGV配置 -->
                    <div v-if="isAgvConfiguration" class="input-settings" :key="item.id">
                        <div class="section-title">AGV配置</div>
                        <div class="prop-row input-property-row input-close-row agv-range-row">
                            <label class="prop-key" for="agv-range">AGV续航</label>
                            <input id="agv-range" class="property-input" type="text" inputmode="decimal"
                                   :value="agvRangeText" :disabled="!item.agvRangeEnabled"
                                   title="输入非负距离（米），∞ 表示无限续航。"
                                   @blur="handleAgvRangeChange" @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">m</span>
                            <label class="input-close-toggle">
                                <input type="checkbox" :checked="item.agvRangeEnabled"
                                       @change="emit('edit-basic', {id: item.id, agvRangeEnabled: $event.target.checked})"/>
                                启用
                            </label>
                        </div>
                        <div class="agv-fleet">
                            <div class="agv-fleet-scroll">
                                <table class="agv-fleet-table" aria-label="AGV配置清单">
                                    <thead>
                                        <tr>
                                            <th scope="col">序号</th><th scope="col">AGV类型</th>
                                            <th scope="col">AGV起始站点</th><th scope="col">AGV数量</th>
                                            <th v-for="field in AGV_FLEET_NUMERIC_COLUMNS" :key="field.key" scope="col"
                                                :title="`单位：${field.unit}`">{{ field.label }}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="(row, index) in agvRows" :key="index" :class="{selected: selectedFleetRow === index}"
                                            :aria-selected="selectedFleetRow === index" @click="selectedFleetRow = index" @focusin="selectedFleetRow = index">
                                            <th scope="row">{{ index + 1 }}</th>
                                            <td>
                                                <input type="text" :value="row.agvType" :aria-label="`第 ${index + 1} 行 AGV类型`"
                                                       @input="updateRow(index, {agvType: $event.target.value})"/>
                                            </td>
                                            <td>
                                                <select :value="row.stationId" :aria-label="`第 ${index + 1} 行 AGV起始站点`"
                                                        @change="setStation(index, $event.target.value)">
                                                    <option value="">请选择</option>
                                                    <option v-for="station in availableStations(index)" :key="station.id" :value="station.id">
                                                        {{ getComponentLabel(station) }}
                                                    </option>
                                                </select>
                                            </td>
                                            <td>
                                                <select :value="row.count" :disabled="!capacities[index]" :aria-label="`第 ${index + 1} 行 AGV数量`"
                                                        @change="updateRow(index, {count: Number($event.target.value)})">
                                                    <option value="" disabled>请选择</option>
                                                    <option v-for="count in Math.min(capacities[index], countOptionLimit)" :key="count" :value="count">{{ count }}</option>
                                                    <option v-if="row.count > countOptionLimit && row.count <= capacities[index]" :value="row.count">{{ row.count }}</option>
                                                </select>
                                                <input v-if="capacities[index] > countOptionLimit" :value="row.count" type="number" min="1"
                                                       :max="capacities[index]" step="1" :aria-label="`第 ${index + 1} 行直接输入 AGV数量`"
                                                       :title="`可直接输入数量，最大 ${capacities[index]} 辆`" @input="setNumber(index, 'count', $event)"/>
                                            </td>
                                            <td v-for="field in AGV_FLEET_NUMERIC_COLUMNS" :key="field.key">
                                                <input :value="row[field.key]" type="number" step="any"
                                                       :aria-label="`第 ${index + 1} 行 ${field.label}（${field.unit}）`"
                                                       :title="`单位：${field.unit}，须大于 0`" @input="setNumber(index, field.key, $event)"/>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div class="agv-fleet-actions">
                                <button type="button" @click="addRow">增加行</button>
                                <button type="button" :disabled="selectedFleetRow === null" @click="deleteRow">删除行</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <template v-if="isAgvConfiguration">
            <div v-show="activeTab === 'agv-routes'" :id="`${tabGroup}-agv-routes-panel`" class="network-panel"
                 role="tabpanel" :aria-labelledby="`${tabGroup}-agv-routes-tab`" tabindex="0">
                <div v-if="activeTab === 'agv-routes'" class="network-table-scroll">
                    <table class="network-table" aria-label="AGV运行路线">
                        <thead><tr>
                            <th scope="col">序号</th><th scope="col" title="仿真使用状态">使用</th>
                            <th scope="col">手工新增</th><th scope="col">路线编号</th><th scope="col">路线长度（m）</th>
                        </tr></thead>
                        <tbody>
                            <tr v-for="(route, index) in routeRows" :key="route.key" tabindex="0"
                                :class="{selected: selectedKey === route.key}" :aria-selected="selectedKey === route.key"
                                @click="selectedKey = route.key" @keydown.enter.prevent="selectedKey = route.key"
                                @keydown.space.prevent="selectedKey = route.key">
                                <th scope="row">{{ index + 1 }}</th><td>—</td><td>{{ route.custom ? '是' : '—' }}</td>
                                <td>{{ route.name }}</td><td>{{ formatLength(route.length) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p v-if="activeTab === 'agv-routes' && selectedRoute" class="route-details">{{ routeDetails }}</p>
                <div class="network-actions">
                    <button type="button" @click="openRouteEditor">新增行</button>
                    <button type="button" :disabled="activeTab !== 'agv-routes' || !selectedRoute?.custom" @click="deleteSelectedRoute">删除行</button>
                </div>
            </div>

            <div v-show="activeTab === 'agv-stations'" :id="`${tabGroup}-agv-stations-panel`" class="network-panel"
                 role="tabpanel" :aria-labelledby="`${tabGroup}-agv-stations-tab`" tabindex="0">
                <div v-if="activeTab === 'agv-stations'" class="network-table-scroll">
                    <table class="network-table" aria-label="站点列表">
                        <thead><tr>
                            <th scope="col">序号</th><th scope="col">站点或端口</th><th scope="col">前驱</th><th scope="col">后继</th>
                        </tr></thead>
                        <tbody>
                            <tr v-for="(endpoint, index) in network.endpoints" :key="endpoint.id">
                                <th scope="row">{{ index + 1 }}</th><td>{{ label(endpoint.id) }}</td>
                                <td>{{ segmentLabels(network.incoming.get(endpoint.id)) }}</td>
                                <td>{{ segmentLabels(network.outgoing.get(endpoint.id)) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div v-show="activeTab === 'agv-segments'" :id="`${tabGroup}-agv-segments-panel`" class="network-panel"
                 role="tabpanel" :aria-labelledby="`${tabGroup}-agv-segments-tab`" tabindex="0">
                <div v-if="activeTab === 'agv-segments'" class="network-table-scroll">
                    <table class="network-table" aria-label="线段列表">
                        <thead><tr>
                            <th scope="col">序号</th><th scope="col">AGV线段编号</th><th scope="col">起点</th>
                            <th scope="col">终点</th><th scope="col">行驶方向</th><th scope="col">长度（m）</th>
                        </tr></thead>
                        <tbody>
                            <tr v-for="(segment, index) in segmentRows" :key="segment.id">
                                <th scope="row">{{ index + 1 }}</th><td>{{ label(segment.id) }}</td>
                                <td>{{ label(segment.fromId) }}</td><td>{{ label(segment.toId) }}</td>
                                <td>{{ pathDirectionLabels[segment.direction] }}</td><td>{{ formatLength(segment.length) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
        <div v-else v-show="activeTab === 'call-agv'" :id="`${tabGroup}-call-agv-panel`" class="component-properties-page"
             role="tabpanel" :aria-labelledby="`${tabGroup}-call-agv-tab`" tabindex="0">
            <div class="agv-call-settings">
                <label class="agv-call-timing">
                    <span>呼叫时机</span>
                    <select v-model="callDraft.timing">
                        <option v-for="option in AGV_CALL_TIMINGS" :key="option.value" :value="option.value">{{ option.label }}</option>
                    </select>
                </label>
                <div class="agv-call-table-scroll">
                    <table class="agv-call-table" aria-label="呼叫AGV规则">
                        <thead>
                            <tr>
                                <th scope="col">序号</th>
                                <th v-for="column in callColumns" :key="column.field" scope="col" :title="column.title">{{ column.label }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(row, index) in callDraft.rows" :key="index" :class="{selected: selectedCallRow === index}"
                                @click="selectedCallRow = index" @focusin="selectedCallRow = index">
                                <th scope="row">{{ index + 1 }}</th>
                                <td v-for="column in callColumns" :key="column.field">
                                    <select v-if="column.options" v-model="row[column.field]" :title="column.title"
                                            :aria-label="`第 ${index + 1} 行${column.label}`">
                                        <option value="">{{ column.field === 'pathId' ? '不指定' : '请选择' }}</option>
                                        <option v-for="option in callOptions[column.options]" :key="option.id" :value="option.id"
                                                :disabled="column.opposite && option.id === row[column.opposite]">
                                            {{ getComponentLabel(option) }}
                                        </option>
                                    </select>
                                    <input v-else v-model="row[column.field]" type="text" :title="column.title"
                                           :placeholder="column.placeholder"
                                           :aria-label="`第 ${index + 1} 行${column.label}`"/>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <div class="agv-call-actions">
                    <button type="button" @click="addCallRow">增加行</button>
                    <button type="button" :disabled="selectedCallRow === null" @click="deleteCallRow">删除行</button>
                </div>
            </div>
        </div>
        <p v-if="saveError" class="properties-save-error" role="status">{{ saveError }}</p>
        <template #footer>
            <button type="button" class="save-button" @click="saveChanges(true)">确定</button>
            <button type="button" @click="saveChanges(false)">应用</button>
            <button type="button" @click="requestClose()">关闭</button>
        </template>
    </Dialog>
    <Dialog v-if="exitPrompt" dialog-type="exit-prompt" centered
            @close="cancelClose" @save="saveChanges(true)" @discard="closeWindow"/>
    <Dialog v-if="editingRoute" dialog-type="agv-route" :route-editor="routeEditor" :icon="item.icon" centered
            @close="editingRoute = false" @save="saveCustomRoute"/>
</template>

<script setup>
import {computed, nextTick, ref, useId, watch} from 'vue';
import Dialog from './Dialog.vue';
import {getComponentLabel} from '../utils/componentLabel.js';
import {formatAgvEndpointLabel} from '../utils/componentPorts.js';
import {AGV_CALL_TIMINGS, getAgvCallDraft, getAgvCallOptions} from '../utils/agvCall.js';
import {AGV_CONFIGURATION_TYPE, AGV_FLEET_NUMERIC_COLUMNS, DEFAULT_AGV_TYPE, DEFAULT_AGV_DIMENSIONS, DEFAULT_AGV_SPEED,
    getAgvDimensions, getAgvParkingStations, getAgvParkingCapacity, parseAgvRange} from '../utils/agvConfiguration.js';
import {getAgvNetwork, getShortestAgvRoutes, getShortestAgvPath, getAgvRouteSegments, getCustomAgvRouteLength} from '../utils/agvNetwork.js';
import {INPUT_ENTITY_TYPES, INPUT_PROPERTY_DEFAULTS, getInputType, isValidInputProperty, parseGenerationInterval, formatGenerationInterval} from "../utils/inputRules.js";
import {WORKSTATION_PROPERTY_DEFAULTS, PARALLEL_WORKSTATION_PROPERTY_DEFAULTS, isValidWorkstationProperty, isValidParallelWorkstationProperty} from "../utils/workstationProperties.js";
import {ASSEMBLY_MODES, getAssemblyPackingType, getAssemblyUnitCount, isValidAssemblyUnitCount} from "../utils/assemblyRecipes.js";
import {DISASSEMBLY_MODES, getDisassemblyUnitCount, isValidDisassemblyUnitCount} from "../utils/disassemblyRecipes.js";
import {getBufferProperty, isValidBufferProperty} from "../utils/bufferProperties.js";

const props = defineProps({
    item: {type: Object, required: true},
    placedComponents: {type: Array, default: () => []},
    hasBasicChanges: Boolean,
    hasPendingEditor: Boolean,
    applyDraft: {type: Function, required: true},
});
const emit = defineEmits(['close', 'edit-basic', 'open-dialog']);
const isAgvConfiguration = computed(() => props.item.type === AGV_CONFIGURATION_TYPE);
const tabs = computed(() => [{id: 'basic', label: '基本属性'}, ...(isAgvConfiguration.value ? [
    {id: 'agv-routes', label: 'AGV运行路线'}, {id: 'agv-stations', label: '站点列表'}, {id: 'agv-segments', label: '线段列表'},
] : [{id: 'call-agv', label: '呼叫AGV'}])]);
const tabGroup = useId();
const activeTab = ref('basic');
const callColumns = [
    {field: 'sourceId', label: '源对象', options: 'sources', opposite: 'destinationId', title: '在源对象的 AGV 下料点装货'},
    {field: 'destinationId', label: '目的对象', options: 'destinations', opposite: 'sourceId', title: '在目的对象的 AGV 上料点卸货'},
    {field: 'partType', label: '工件类型', placeholder: '必填'},
    {field: 'partName', label: '工件名称', placeholder: '选填'},
    {field: 'agvType', label: 'AGV类型'},
    {field: 'pathId', label: '指定路径', options: 'paths', title: '选填'},
    {field: 'loadingTime', label: '装载时间', title: '格式：dd:hh:mm:ss.ms'},
    {field: 'unloadingTime', label: '卸载时间', title: '格式：dd:hh:mm:ss.ms'},
];
const callOptions = computed(() => getAgvCallOptions(props.placedComponents));
const callDraft = ref(getAgvCallDraft(props.item.agvCall));
let savedCall = JSON.stringify(callDraft.value);
const isDirty = computed(() => props.hasBasicChanges || JSON.stringify(callDraft.value) !== savedCall);
const selectedCallRow = ref(null);
const saveError = ref('');
const exitPrompt = ref(false);
const editingRoute = ref(false);
const pendingEditor = computed(() => props.hasPendingEditor || editingRoute.value);
let afterClose;

watch(() => props.item?.agvCall, settings => {
    if (JSON.stringify(callDraft.value) === savedCall) setSavedCall(settings);
});
watch(callDraft, () => { saveError.value = ''; }, {deep: true});
watch(pendingEditor, pending => { if (!pending) saveError.value = ''; });

function setSavedCall(settings) {
    const draft = getAgvCallDraft(settings);
    savedCall = JSON.stringify(draft);
    callDraft.value = draft;
}

function addCallRow() {
    callDraft.value.rows.push({sourceId: '', destinationId: '',
        partType: '', partName: '', agvType: 'AGV', pathId: '', loadingTime: '1:0', unloadingTime: '1:0'});
    selectedCallRow.value = callDraft.value.rows.length - 1;
}

function deleteCallRow() {
    if (selectedCallRow.value === null) return;
    const rows = callDraft.value.rows;
    rows.splice(selectedCallRow.value, 1);
    selectedCallRow.value = rows.length ? Math.min(selectedCallRow.value, rows.length - 1) : null;
}

function blurFieldOnEscape(event) {
    if (event.key === 'Escape' && event.target?.matches?.('input, select, textarea')) event.target.blur();
}

async function requestClose(next) {
    await nextTick();
    if (exitPrompt.value) return;
    if (pendingEditor.value) {
        saveError.value = '请先完成或关闭当前子窗口。';
        return;
    }
    afterClose = next;
    if (isDirty.value) exitPrompt.value = true;
    else closeWindow();
}

function closeWindow() {
    exitPrompt.value = false;
    emit('close');
    afterClose?.();
    afterClose = undefined;
}

function cancelClose() {
    exitPrompt.value = false;
    afterClose = undefined;
}

function saveChanges(closeAfterSave) {
    if (pendingEditor.value) {
        saveError.value = '请先完成或关闭当前子窗口。';
        return;
    }
    const result = props.applyDraft(callDraft.value);
    saveError.value = result.error ?? '';
    exitPrompt.value = false;
    if (saveError.value) {
        if (result.tab) activeTab.value = result.tab;
        afterClose = undefined;
        return;
    }
    if (!isAgvConfiguration.value) setSavedCall(result.settings);
    if (closeAfterSave) closeWindow();
}

// 生产组件基本属性
const bufferCapacity = computed(() => getBufferProperty(props.item, 'bufferCapacity'));
const minimumStayTime = computed(() => getBufferProperty(props.item, 'minimumStayTime'));

function handleBufferPropertyChange(field, event) {
    const item = props.item;
    if (item?.type !== 'buffer') return;
    const duration = field === 'minimumStayTime';
    const raw = event.target.value;
    const value = duration ? parseGenerationInterval(raw, {allowZero: true}) : Number(raw);
    const current = getBufferProperty(item, field);
    const valid = isValidBufferProperty(field, value);
    const displayValue = valid ? value : current;
    event.target.value = duration ? formatGenerationInterval(displayValue) : String(displayValue);
    if (valid && value !== current) emit('edit-basic', {id: item.id, [field]: value});
}
const assemblyMode = computed(() => props.item?.assemblyMode ?? 'parts');
const assemblyUnitCount = computed(() => getAssemblyUnitCount(props.item));
const assemblyRecipes = computed(() => props.item?.assemblyRecipes ?? []);
const selectedAssemblyRow = ref(null);
const assemblyModeForEdit = ref(null);
const disassemblyMode = computed(() => props.item?.disassemblyMode ?? 'parts');
const disassemblyUnitCount = computed(() => getDisassemblyUnitCount(props.item));
const disassemblyRecipes = computed(() => props.item?.disassemblyRecipes ?? []);
const selectedDisassemblyRow = ref(null);
watch(() => props.item?.id, () => {
    selectAssemblyRow(null);
    selectDisassemblyRow(null);
});

function handleDisassemblyUnitCountChange(event) {
    const item = props.item;
    if (item?.type !== 'disassemblyWorkstation') return;
    const count = Number(event.target.value);
    const current = disassemblyUnitCount.value;
    event.target.value = String(isValidDisassemblyUnitCount(count) ? count : current);
    if (isValidDisassemblyUnitCount(count) && count !== current) {
        emit('edit-basic', {id: item.id, disassemblyUnitCount: count});
    }
}

function selectDisassemblyRow(index) {
    selectedDisassemblyRow.value = selectedDisassemblyRow.value === index ? null : index;
}

function openDisassemblyRecipe(rowIndex) {
    if (rowIndex !== null && !disassemblyRecipes.value[rowIndex]) return;
    emit('open-dialog', {itemId: props.item.id, dialogType: 'disassembly-recipe', rowIndex});
}

function deleteDisassemblyRecipe() {
    if (!disassemblyRecipes.value[selectedDisassemblyRow.value]) return;
    emit('edit-basic', {
        id: props.item.id,
        disassemblyRecipes: disassemblyRecipes.value.filter((_, index) => index !== selectedDisassemblyRow.value),
    });
    selectDisassemblyRow(null);
}

function handleAssemblyUnitCountChange(event) {
    const item = props.item;
    if (item?.type !== 'assemblyWorkstation') return;
    const count = Number(event.target.value);
    const current = assemblyUnitCount.value;
    if (!isValidAssemblyUnitCount(count)) {
        event.target.value = String(current);
        return;
    }
    event.target.value = String(count);
    if (count !== current) emit('edit-basic', {id: item.id, assemblyUnitCount: count});
}

function selectAssemblyRow(index) {
    selectedAssemblyRow.value = selectedAssemblyRow.value === index ? null : index;
    assemblyModeForEdit.value = null;
}

function selectAssemblyMode(mode) {
    emit('edit-basic', {id: props.item.id, assemblyMode: mode});
    const recipe = assemblyRecipes.value[selectedAssemblyRow.value];
    assemblyModeForEdit.value = recipe ? {recipe, mode} : null;
}

function openAssemblyRecipe(rowIndex) {
    const recipe = assemblyRecipes.value[rowIndex];
    if (rowIndex !== null && !recipe) return;
    const pending = assemblyModeForEdit.value;
    emit('open-dialog', {
        itemId: props.item.id, dialogType: 'assembly-recipe', rowIndex,
        editMode: pending && pending.recipe === recipe ? pending.mode : undefined,
    });
}

function deleteAssemblyRecipe() {
    if (!assemblyRecipes.value[selectedAssemblyRow.value]) return;
    emit('edit-basic', {
        id: props.item.id,
        assemblyRecipes: assemblyRecipes.value.filter((_, index) => index !== selectedAssemblyRow.value),
    });
    selectAssemblyRow(null);
}

const workpieceDisplayOptions = [
    {value: 'recommended', label: '按推荐大小'},
    {value: 'actual', label: '按实际大小'},
];
const inputProperties = computed(() => Object.fromEntries(
    Object.entries(INPUT_PROPERTY_DEFAULTS).map(([field, defaultValue]) =>
        [field, field === 'inputType' ? getInputType(props.item) : props.item?.[field] ?? defaultValue]),
));
const workstationTimeProperties = [
    {field: 'processingTime', label: '加工时长'},
    {field: 'setupTime', label: '准备时长'},
];
const workstationProperties = computed(() => Object.fromEntries(
    Object.entries(WORKSTATION_PROPERTY_DEFAULTS).map(([field, defaultValue]) =>
        [field, props.item?.[field] ?? defaultValue]),
));
const parallelWorkstationProperties = computed(() => Object.fromEntries(
    Object.entries(PARALLEL_WORKSTATION_PROPERTY_DEFAULTS).map(([field, defaultValue]) =>
        [field, props.item?.[field] ?? defaultValue]),
));
const handleEquipmentCountChange = (event) => {
    const item = props.item;
    if (item?.type !== 'parallelWorkstation') return;
    const raw = event.target.value.trim();
    const count = raw === '' ? NaN : Number(raw);
    if (!isValidParallelWorkstationProperty('equipmentCount', count)) {
        event.target.value = String(parallelWorkstationProperties.value.equipmentCount);
        return;
    }
    event.target.value = String(count);
    if (count !== parallelWorkstationProperties.value.equipmentCount) {
        emit('edit-basic', {id: item.id, equipmentCount: count});
    }
};
const handleWorkstationTimeChange = (field, event) => {
    const item = props.item;
    if (item?.type !== 'workstation' && item?.type !== 'parallelWorkstation') return;
    const seconds = parseGenerationInterval(event.target.value, {allowZero: true});
    if (!isValidWorkstationProperty(field, seconds)) {
        event.target.value = formatGenerationInterval(workstationProperties.value[field]);
        return;
    }
    event.target.value = formatGenerationInterval(seconds);
    if (seconds !== workstationProperties.value[field]) {
        emit('edit-basic', {id: item.id, [field]: seconds});
    }
};
const handleGenerationIntervalChange = (event) => {
    const item = props.item;
    if (item?.type !== 'systemInput') return;
    const seconds = parseGenerationInterval(event.target.value);
    if (!isValidInputProperty('generationInterval', seconds)) {
        event.target.value = formatGenerationInterval(inputProperties.value.generationInterval);
        return;
    }
    event.target.value = formatGenerationInterval(seconds);
    if (seconds !== inputProperties.value.generationInterval) {
        emit('edit-basic', {id: item.id, generationInterval: seconds});
    }
};
const handleInputPropertyChange = (field, event) => {
    const item = props.item;
    if (item?.type !== 'systemInput') return;
    const raw = event.target.value.trim();
    let value = raw === '' ? NaN : Number(raw);
    if (field === 'inputCloseEnabled') value = event.target.checked;
    if (field === 'inputType' || field === 'inputRuleMode') value = raw;
    if (!isValidInputProperty(field, value)) {
        event.target.value = String(inputProperties.value[field]);
        return;
    }
    if (value !== inputProperties.value[field]) {
        emit('edit-basic', {id: item.id, [field]: value});
    }
};

const agvRangeText = computed(() => String(props.item?.agvRangeEnabled ? props.item.agvRange ?? '∞' : '∞'));


function handleAgvRangeChange(event) {
    const item = props.item;
    if (item?.type !== 'AGVconfiguration' || !item.agvRangeEnabled) return;
    const range = parseAgvRange(event.target.value);
    if (range !== undefined && range !== (item.agvRange ?? null)) {
        emit('edit-basic', {id: item.id, agvRange: range});
    }
    event.target.value = agvRangeText.value;
}

// AGV 车队配置
const editFleetRows = agvRows => emit('edit-basic', {id: props.item.id, agvRows});
const countOptionLimit = 500;
const selectedFleetRow = ref(null);
const agvRows = computed(() => (props.item.agvRows ?? []).map(row => ({
    ...row, ...getAgvDimensions(row), agvType: row.agvType ?? DEFAULT_AGV_TYPE,
    emptySpeed: row.emptySpeed ?? DEFAULT_AGV_SPEED, loadedSpeed: row.loadedSpeed ?? DEFAULT_AGV_SPEED,
})));
const parkingStations = computed(() => getAgvParkingStations(props.placedComponents));
const stationById = computed(() => new Map(parkingStations.value.map(station => [station.id, station])));
const capacities = computed(() => agvRows.value.map(row => getAgvParkingCapacity(stationById.value.get(row.stationId), row)));

watch(() => props.item?.agvRows?.length ?? 0, length => {
    if (selectedFleetRow.value !== null && selectedFleetRow.value >= length) selectedFleetRow.value = null;
});

function availableStations(index) {
    const used = new Set(agvRows.value.filter((_, rowIndex) => rowIndex !== index).map(row => row.stationId));
    return parkingStations.value.filter(station => !used.has(station.id) || agvRows.value[index].stationId === station.id);
}

function updateRow(index, changes) {
    editFleetRows(agvRows.value.map((row, rowIndex) => rowIndex === index ? {...row, ...changes} : row));
}

function setNumber(index, field, event) {
    updateRow(index, {[field]: event.target.value === '' ? '' : event.target.valueAsNumber});
}

function setStation(index, stationId) {
    const count = getAgvParkingCapacity(stationById.value.get(stationId), agvRows.value[index]) ? 1 : '';
    updateRow(index, {stationId, count});
}

function addRow() {
    selectedFleetRow.value = agvRows.value.length;
    editFleetRows([...agvRows.value, {agvType: DEFAULT_AGV_TYPE, stationId: '', count: '',
        ...DEFAULT_AGV_DIMENSIONS, emptySpeed: DEFAULT_AGV_SPEED, loadedSpeed: DEFAULT_AGV_SPEED}]);
}

function deleteRow() {
    if (selectedFleetRow.value === null) return;
    const rows = agvRows.value.filter((_, index) => index !== selectedFleetRow.value);
    selectedFleetRow.value = rows.length ? Math.min(selectedFleetRow.value, rows.length - 1) : null;
    editFleetRows(rows);
}

// AGV 路网
const customRoutes = computed(() => props.item.agvCustomRoutes ?? []);
const network = computed(() => getAgvNetwork(props.placedComponents));
const segmentRows = computed(() => [...network.value.segments.values()]);
const pathDirectionLabels = {forward: '正向', reverse: '反向', bidirectional: '双向'};
const shortest = computed(() => getShortestAgvRoutes(network.value));
const labels = computed(() => new Map([
    ...network.value.endpoints.map(endpoint => [endpoint.id,
        formatAgvEndpointLabel(getComponentLabel(endpoint.component ?? endpoint), endpoint.portKey)]),
    ...segmentRows.value.map(segment => [segment.id, getComponentLabel(segment.item)]),
]));
const label = id => labels.value.get(id) ?? id;
const segmentLabels = segments => segments.map(segment => label(segment.id)).join('、') || '—';
const formatLength = length => Number.isFinite(length) ? Number(length.toFixed(4)) : '—';
const routeRows = computed(() => [
    ...shortest.value.rows.map(route => ({...route, key: JSON.stringify([route.fromId, route.toId]),
        name: `${label(route.fromId)} → ${label(route.toId)}`})),
    ...customRoutes.value.map(route => ({...route, key: `custom:${route.name}`, custom: true,
        length: getCustomAgvRouteLength(network.value, route)})),
]);
const selectedKey = ref(null);
const selectedRoute = computed(() => routeRows.value.find(route => route.key === selectedKey.value));
const routeDetails = computed(() => {
    const route = selectedRoute.value;
    if (!route) return '';
    if (route.length === null) return '该路线的站点或线段连接已失效。';
    const pathIds = route.custom ? route.pathIds : getShortestAgvPath(shortest.value, route.fromId, route.toId);
    const segments = getAgvRouteSegments(network.value, route.fromId, pathIds);
    return [label(route.fromId), ...segments.flatMap(segment => [label(segment.id), label(segment.toId)])].join(' → ');
});
const routeEditor = computed(() => ({network: network.value, labels: labels.value,
    shortest: shortest.value, customRoutes: customRoutes.value}));

function openRouteEditor() {
    editingRoute.value = true;
}

function saveCustomRoute(route) {
    emit('edit-basic', {id: props.item.id, agvCustomRoutes: [...customRoutes.value, route]});
    selectedKey.value = 'custom:' + route.name;
    editingRoute.value = false;
}

function deleteSelectedRoute() {
    const route = selectedRoute.value;
    if (!route?.custom) return;
    emit('edit-basic', {id: props.item.id, agvCustomRoutes: customRoutes.value.filter(item => item.name !== route.name)});
    selectedKey.value = null;
}

defineExpose({requestClose});

function moveTabFocus(event, index) {
    const next = {
        ArrowLeft: (index + tabs.value.length - 1) % tabs.value.length,
        ArrowRight: (index + 1) % tabs.value.length,
        Home: 0,
        End: tabs.value.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    activeTab.value = tabs.value[next].id;
    document.getElementById(`${tabGroup}-${activeTab.value}-tab`)?.focus();
}
</script>

<style scoped>
.component-properties-tabs {
    display: flex;
    flex: 0 0 auto;
    gap: 4px;
    padding: 0 8px;
    border-block: 1px solid #dbe2eb;
}
.component-properties-tabs .component-properties-tab {
    padding: 8px 14px 6px;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 4px 4px 0 0;
    background: transparent;
}
.component-properties-tabs .component-properties-tab:hover { background: #eef4ff; }
.component-properties-tabs .component-properties-tab[aria-selected='true'] {
    border-bottom-color: #0780ff;
    background: #eaf2ff;
    color: #1d4ed8;
}
.component-properties-page { flex: 1; width: 100%; min-height: 0; }
.component-properties-form { max-width: 560px; }
.agv-call-settings { display: flex; flex-direction: column; gap: 8px; height: 100%; padding: 12px 14px 0; }
.agv-call-timing { display: flex; align-items: center; gap: 10px; }
.agv-call-timing select { min-width: 150px; }
.agv-call-table-scroll { flex: 1; min-height: 0; overflow: auto; border: 1px solid #cbd5e1; background: #fff; }
.agv-call-table { width: 100%; min-width: 970px; border-collapse: collapse; table-layout: fixed; }
.agv-call-table th, .agv-call-table td { padding: 4px; text-align: center; border-bottom: 1px solid #e2e8f0; }
.agv-call-table thead { position: sticky; top: 0; background: #f3f6fa; }
.agv-call-table thead th:first-child { width: 42px; }
.agv-call-table tr.selected { background: #dbeafe; }
.agv-call-settings select, .agv-call-settings input {
    box-sizing: border-box; max-width: 100%; padding: 4px; border: 1px solid #cbd5e1;
    border-radius: 4px; background: #fff; color: #1f2937; font: inherit;
}
.agv-call-table select, .agv-call-table input { width: 100%; }
.agv-call-actions { display: flex; gap: 8px; }
.properties-save-error { margin: 8px 14px 0; color: #b91c1c; }
.process-properties { height: 100%; overflow: auto; padding: 16px; }
.input-settings { display: flex; flex-direction: column; gap: 10px; }
.prop-row.input-property-row { display: grid; }
.input-property-row { grid-template-columns: 84px minmax(0, 1fr) 14px; gap: 6px; }
.input-rule-row { grid-template-columns: 84px minmax(0, 1fr) 28px; }
.buffer-property-row { grid-template-columns: 96px minmax(0, 1fr) 14px; }
.input-close-row { grid-template-columns: 84px minmax(0, 1fr) 14px auto; }
.input-property-row .property-input { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; background: white; }
.input-property-row .property-input:focus { outline: 2px solid #93c5fd; outline-offset: 1px; }
.input-property-row .property-input:disabled { background: #f3f4f6; color: #9ca3af; cursor: not-allowed; }
.input-type-control { position: relative; min-width: 0; }
.input-type-control .property-input {
    appearance: none;
    padding: 3px 28px 3px 8px;
    border-radius: 5px;
    cursor: pointer;
}
.input-type-control .property-input:hover { border-color: #94a3b8; }
.input-type-control::after {
    content: '';
    position: absolute;
    top: 50%;
    right: 11px;
    width: 6px;
    height: 6px;
    border: solid #475569;
    border-width: 0 1.5px 1.5px 0;
    transform: translateY(-70%) rotate(45deg);
    pointer-events: none;
}
.input-rule-row .btn { justify-content: center; min-width: 0; margin: 0; padding: 4px; }
.input-rule-row .btn-img { margin: 0; }
.input-close-toggle { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; color: #6b7280; cursor: pointer; }
.input-close-toggle input { margin: 0; accent-color: #0780ff; }
.workpiece-display-row { grid-template-columns: 84px minmax(0, 1fr); align-items: start; }
.workpiece-display-options { display: flex; flex-direction: column; gap: 8px; }
.assembly-mode-row { align-items: flex-start; }
.disassembly-hint { margin: 0; font-size: 12px; color: #6b7280; }
.assembly-table-container { max-height: 180px; overflow: auto; border: 1px solid #d1d5db; border-radius: 4px; }
.assembly-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 12px; }
.assembly-table th, .assembly-table td { padding: 6px 3px; text-align: center; font-weight: normal; }
.assembly-table thead { position: sticky; top: 0; background: #f3f4f6; }
.assembly-table th:first-child { width: 36px; }
.assembly-table th:last-child { width: 76px; }
.assembly-table td { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.assembly-table tbody tr { cursor: pointer; border-top: 1px solid #e5e7eb; }
.assembly-table tr.selected { background: #dbeafe; color: #1e40af; }
.assembly-table tr:focus-visible { outline: 1px solid #2563eb; outline-offset: -1px; }
.assembly-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.assembly-actions button { flex: 1 0 auto; }
.assembly-actions button,
.property-action-button { padding: 4px 6px; border: 1px solid #d1d5db; border-radius: 4px; background: white; font: inherit; font-size: 12px; cursor: pointer; }
.assembly-actions button:hover,
.property-action-button:hover { background-color: #e8eaf0; }
.assembly-actions button:disabled { opacity: .5; cursor: default; }
.square-radio-label { display: inline-flex; align-items: center; gap: 6px; color: #374151; cursor: pointer; }
.square-radio {
    appearance: none;
    display: grid;
    place-content: center;
    flex: 0 0 14px;
    width: 14px;
    height: 14px;
    margin: 0;
    border: 1px solid #9ca3af;
    border-radius: 2px;
    background: white;
    cursor: pointer;
}
.square-radio:checked { border-color: #0780ff; background: #0780ff; }
.square-radio:checked::after { content: '✓'; color: white; font-size: 11px; line-height: 12px; }
.square-radio:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
.btn {
    display: flex;
    border-radius: 8px;
    border: none;
    background-color: #fefefe;
    align-items: center;
    padding: 4px 6px;
    margin-right: 6px;
    user-select: none;
    cursor: pointer;
}
.btn:hover {
    background-color: #e8eaf0;
}
.btn-img {
    width: 18px;
    height: 18px;
    margin-right: 4px;
    user-select: none;
    -webkit-user-drag: none;
}

.prop-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.property-input {
    width: 72px;
    padding: 4px 6px;
    border: 1px solid #d1d5db;
    border-radius: 3px;
    font-size: 13px;
    color: #1f2937;
}

.property-unit { color: #6b7280; font-size: 12px; }
.section-title {
    font-size: 13px;
    font-weight: 600;
    color: #1f2937;
    padding-bottom: 6px;
    border-bottom: 1px solid #e5e7eb;
    user-select: none;
}

.prop-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
}

.prop-key {
    flex: 0 0 auto;
    min-width: 60px;
    color: #6b7280;
    user-select: none;
    white-space: nowrap;
}

.agv-range-row { max-width: 530px; }
.agv-fleet { display: flex; flex-direction: column; gap: 8px; width: 100%; min-width: 0; }
.agv-fleet-scroll { overflow-x: auto; border: 1px solid #dbe2eb; background: white; }
.agv-fleet-table { width: 100%; min-width: 710px; border-collapse: collapse; table-layout: fixed; }
.agv-fleet-table th, .agv-fleet-table td { padding: 5px 6px; text-align: center; border-bottom: 1px solid #e2e8f0; }
.agv-fleet-table thead { background: #f3f6fa; }
.agv-fleet-table thead th:first-child { width: 46px; }
.agv-fleet-table thead th:nth-child(3) { width: 18%; }
.agv-fleet-table tr.selected { background: #dbeafe; }
.agv-fleet-table input, .agv-fleet-table select {
    box-sizing: border-box; width: 100%; min-width: 0; padding: 4px; border: 1px solid #cbd5e1;
    border-radius: 4px; background: white; color: inherit; font: inherit;
}
.agv-fleet-actions { display: flex; gap: 8px; }
.network-panel { display: flex; flex: 1; flex-direction: column; gap: 8px; min-height: 0; padding: 12px 14px 0; }
.network-table-scroll { flex: 1; min-height: 0; overflow: auto; border: 1px solid #cbd5e1; background: #fff; }
.network-table { width: 100%; border-collapse: collapse; }
.network-table th, .network-table td { padding: 5px 8px; text-align: center; border-bottom: 1px solid #e2e8f0; }
.network-table thead { position: sticky; top: 0; background: #f3f6fa; }
.network-table thead th:first-child { width: 52px; }
.network-table tr.selected { background: #dbeafe; }
.network-actions { display: flex; gap: 8px; }
.route-details { margin: 0; overflow-wrap: anywhere; color: #374151; }
</style>
