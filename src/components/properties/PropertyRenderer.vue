<template>
    <div class="property-fields">
        <template v-for="field in visibleFields" :key="field.key">
            <ShapeEditor v-if="field.editor === 'shape'" :item="item" :live="live" @change="emit('change', $event)"
                         @sketch-change="emit('sketch-change', $event)"/>
            <InputComponentProperties v-else-if="field.editor === 'production'" :sections="field.sections" :item="item" :components="components"
                @change="emit('change', $event)" @pending-editor="emit('pending-editor', $event)"
                @edit-rules="emit('open-dialog', {itemId: item.id, dialogType: 'input-rule'})"/>
            <AgvPathProperties v-else-if="field.editor === 'route'" :selected-item="item" :placed-components="components"
                @update-component-properties="emit('change', $event)" @open-dialog="emit('open-dialog', $event)"/>
            <AgvFleetProperties v-else-if="field.editor === 'agv-fleet'" :item="item" :components="components"
                @change="emit('change', $event)"/>
            <AgvNetworkProperties v-else-if="field.editor === 'agv-network'" :item="item" :components="components"
                :section="field.key"/>
            <ObstacleProperties v-else-if="field.editor === 'obstacle-settings'" :item="item"
                @open-dialog="emit('open-dialog', $event)"/>
            <WarehouseProperties v-else-if="field.editor === 'warehouse'" :item="item"
                @change="emit('change', $event)"/>
            <button v-else-if="field.editor === 'component-properties'" type="button" class="open-properties"
                    @click="emit('open-component-properties', item.id)">{{ field.label }}</button>
            <component v-else-if="field.component" :is="field.component" :item="item" :field="field"
                       @change="emit('change', $event)"/>
            <div v-else class="field-row" :class="{'field-pair': field.editor === 'pair', 'size-pair': field.key === 'dimensions'}">
                <PropertyField v-for="part in field.fields ?? [field]" :key="part.key"
                               :field="part" :item="item" :components="components" :live="live" @change="emit('change', $event)"/>
            </div>
        </template>
    </div>
</template>

<script setup>
import {computed} from 'vue';
import PropertyField from './PropertyField.vue';
import ShapeEditor from './ShapeEditor.vue';
import InputComponentProperties from '../InputComponentProperties.vue';
import AgvPathProperties from '../AgvPathProperties.vue';
import AgvFleetProperties from '../AgvFleetProperties.vue';
import AgvNetworkProperties from '../AgvNetworkProperties.vue';
import ObstacleProperties from '../ObstacleProperties.vue';
import WarehouseProperties from '../WarehouseProperties.vue';

const props = defineProps({
    item: {type: Object, required: true},
    group: {type: Object, required: true},
    live: Boolean,
    components: {type: Array, default: () => []},
});
const emit = defineEmits(['change', 'open-dialog', 'open-component-properties', 'pending-editor', 'sketch-change']);
const visibleFields = computed(() => props.group.fields.filter(field => !field.visible || field.visible(props.item)));
</script>

<style scoped>
.property-fields {
    --label: 104px;
    --unit: 32px;
    --second-label: 52px;
    --gap: 8px;
    display: grid;
    gap: 12px;
    min-width: 460px;
    color: #374151;
    font-size: 13px;
}
.field-row {
    display: grid;
    grid-template-columns: var(--label) minmax(0, 1fr) var(--unit);
    align-items: center;
    gap: var(--gap);
}
.field-pair {
    grid-template-columns: var(--label) minmax(0, 1fr) var(--unit) var(--second-label) minmax(0, 1fr) var(--unit);
}
.property-fields:has(> .open-properties, > .warehouse-properties) { min-width: 0; }
.open-properties {
    justify-self: start;
    padding: 6px 10px;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    background: #fff;
    color: #334155;
    cursor: pointer;
}
.open-properties:hover { background: #eaf2ff; }
.property-fields:has(.size-pair) { min-width: 520px; --unit: 82px; }
.size-pair { --second-label: 76px; grid-template-columns: var(--label) minmax(0, 1fr) 20px var(--second-label) minmax(0, 1fr) var(--unit); }
</style>
