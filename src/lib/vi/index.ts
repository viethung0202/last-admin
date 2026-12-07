import { app } from './app'
import { products } from './products'
import { orders } from './orders'
import { settings } from './settings'
import { online } from './online'
import { builder } from './builder'
import { errors } from './errors'

// one dictionary per page group, English text -> Vietnamese
export const vi: Record<string, string> = { ...app, ...products, ...orders, ...settings, ...online, ...builder, ...errors }
