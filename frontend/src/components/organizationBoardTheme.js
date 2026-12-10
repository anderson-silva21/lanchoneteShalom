import {
  BookOpen, Church, Cross, Flame, Handshake, HeartHandshake, Landmark, Music2, Star, Users
} from 'lucide-react'

export const BOARD_ICON_OPTIONS = [
  { key: 'music', Icon: Music2, label: 'Música' },
  { key: 'users', Icon: Users, label: 'Pessoas' },
  { key: 'church', Icon: Church, label: 'Igreja' },
  { key: 'heart', Icon: HeartHandshake, label: 'Pastoral' },
  { key: 'book', Icon: BookOpen, label: 'Livro' },
  { key: 'cross', Icon: Cross, label: 'Cruz' },
  { key: 'star', Icon: Star, label: 'Estrela' },
  { key: 'flame', Icon: Flame, label: 'Chama' },
  { key: 'handshake', Icon: Handshake, label: 'Parceria' },
  { key: 'landmark', Icon: Landmark, label: 'Instituição' }
]

export const BOARD_COLOR_SWATCHES = [
  '#5b9bd5', '#e67e22', '#27ae60', '#f1c40f', '#8e44ad',
  '#0b3a6e', '#c0392b', '#16a085', '#d35400', '#2c3e50'
]
