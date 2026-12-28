import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

interface RoomStore {
  sidePanelOpen: boolean
  /** How many times the panel was opened or closed by hand, in any call. */
  sidePanelToggles: number
  toggleSidePanel: () => void
}

export const useRoomStore = create<RoomStore>()(
  devtools(
    (set) => ({
      sidePanelOpen: true,
      sidePanelToggles: 0,
      toggleSidePanel: () =>
        set((state) => ({
          sidePanelOpen: !state.sidePanelOpen,
          sidePanelToggles: state.sidePanelToggles + 1,
        })),
    }),
    { name: 'room-store' }
  )
)
