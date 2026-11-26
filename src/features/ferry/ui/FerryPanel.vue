<script setup lang="ts">
import { computed } from "vue";
import { ArrowRight, CircleAlert, CircleCheck, Minus, Sailboat } from "lucide-vue-next";
import { cellLabel } from "@/shared/grid";
import type { FerryPreview } from "@/app/preview";

const props = defineProps<{ preview: FerryPreview; cargoCore: boolean }>();

const riderText = computed(() => {
  if (props.preview.rider === "player") return "玩家";
  if (props.preview.rider === "guard") return `守卫 ${props.preview.guardId}`;
  return "空载";
});
</script>

<template>
  <section class="status-section ferry-section" aria-labelledby="ferry-heading">
    <div class="section-heading">
      <h2 id="ferry-heading">渡台</h2>
      <span class="ferry-position" data-ferry-position>
        {{ cellLabel(preview.stop) }}<ArrowRight :size="12" />{{ cellLabel(preview.next) }}
      </span>
    </div>
    <div class="ferry-status">
      <span class="ferry-token"><Sailboat :size="14" />{{ riderText }}</span>
      <span v-if="cargoCore" class="ferry-cargo">核心在台</span>
    </div>
    <ul v-if="preview.engaged" class="ferry-actions" aria-label="渡台行动预览">
      <li v-for="action in preview.actions" :key="action.key" :data-kind="action.kind"
        :class="{ reachable: action.reachable, collides: action.collides, invalid: action.kind === 'invalid' }">
        <span class="action-key">{{ action.key }}</span>
        <span class="action-label">{{ action.label }}</span>
        <span v-if="action.kind !== 'invalid'" class="action-tag">
          <CircleCheck v-if="action.reachable" :size="12" /><CircleAlert v-else :size="12" />{{ action.reachable ? '端点可达' : '途中会相撞' }}
        </span>
        <span v-else class="action-tag invalid-tag"><Minus :size="12" />受阻</span>
      </li>
    </ul>
    <p v-else class="ferry-hint">靠近轨道起点或终点可登渡；台上移动无声，落回金属地面会作响。</p>
  </section>
</template>
