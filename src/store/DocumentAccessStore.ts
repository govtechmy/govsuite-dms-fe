import { create } from 'zustand'

export type DocumentAccessStore = {
  accessLevel: string
  setAccessLevel: (level: string) => void
  resetAccessLevel: () => void
}

export const useDocumentAccessStore = create<DocumentAccessStore>((set) => ({
  accessLevel: '',
  setAccessLevel: (level: string) => set({ accessLevel: level }),
  resetAccessLevel: () => set({ accessLevel: '' }),
}))
