import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

interface RoomStore {
  sidePanelOpen: boolean
  toggleSidePanel: () => void
}

export const useRoomStore = create<RoomStore>()(
  devtools(
    (set) => ({
      sidePanelOpen: true,
      toggleSidePanel: () => set((state) => ({ sidePanelOpen: !state.sidePanelOpen })),
    }),
    { name: 'room-store' }
  )
)
