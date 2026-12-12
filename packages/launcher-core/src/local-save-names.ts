// Match the engine's native filenames exactly. Backup companions never count as a playable slot.
export const localSaveNames = {
  mv: {
    slot: /^file[0-9]{1,6}\.rpgsave$/u,
    companion: /^(?:config|global|file[0-9]{1,6})\.rpgsave(?:\.bak)?$/u,
  },
  mz: {
    slot: /^file[0-9]{1,6}\.rmmzsave$/u,
    companion: /^(?:config|global|file[0-9]{1,6})\.rmmzsave(?:\.bak)?$/u,
  },
  renpy: {
    slot: /^(?:[0-9]{1,6}|auto|quick)-[0-9]{1,6}(?:-LT[0-9]{1,4})?\.save$/u,
    companion: /^persistent(?:\.bak)?$/u,
  },
} as const;
