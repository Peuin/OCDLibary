import type { Component } from 'vue'
import { BookOpen, Church, Flame, Globe, HandHeart, HeartHandshake, Mountain, Sailboat, Sparkles, Users, UsersRound } from '@lucide/vue'
import type { IntroIconName } from '../data/introContent'

export const INTRO_ICONS: Record<IntroIconName, Component> = {
  mountain: Mountain,
  book: BookOpen,
  church: Church,
  sailboat: Sailboat,
  flame: Flame,
  globe: Globe,
  prayer: Sparkles,
  poverty: HandHeart,
  community: Users,
  friars: HeartHandshake,
  laity: UsersRound,
}
