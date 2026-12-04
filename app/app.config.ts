export default defineAppConfig({
  ui: {
    colors: {
      primary: 'miku',
      secondary: 'magenta',
      neutral: 'slate',
    },
    button: {
      defaultVariants: {
        size: 'md',
      },
    },
    chatMessages: {
      slots: {
        // Drop the palette's last-message viewport reservation: the dock should scroll
        // only when the transcript really overflows, not stretch the newest reply.
        root: 'w-full flex flex-col gap-1 flex-1 px-2.5',
      },
    },
  },
})
