<script setup lang="ts">
const query = ref('')
const rows = shallowRef([
  { id: 1, name: 'Praha' },
  { id: 2, name: 'Brno' },
])

const { createSearchIndex } = useSearching()
const index = createSearchIndex({
  rowsRef: rows,
  fuseOptions: { keys: ['name'] },
})
const matches = computed(() => index.query(query.value))
</script>

<template>
  <label>
    Search cities
    <input
      v-model="query"
      type="search"
    >
  </label>
  <ul>
    <li
      v-for="{ item } in matches"
      :key="item.id"
    >
      {{ item.name }}
    </li>
  </ul>
</template>
