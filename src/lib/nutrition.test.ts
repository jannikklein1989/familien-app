import { describe, expect, it } from 'vitest'
import { avgKcal, cleanBarcode, kcalLabel, parseOff, perPortion } from './nutrition'
import { mergeIngredients, planShopping, portionFactor } from './mealplan'
import type { Recipe, ShoppingItem } from './types'

describe('Nährwerte aus gescannten Zutaten', () => {
  const items = [
    { barcode: '1', name: 'Hähnchenbrust', grams: 600, kcal_100: 110, protein_100: 23, carbs_100: 0, fat_100: 1.5 },
    { barcode: '2', name: 'Reis', grams: 250, kcal_100: 350, protein_100: 7, carbs_100: 78, fat_100: 0.6 },
  ]
  it('rechnet pro Portion', () => {
    const n = perPortion(items, 4)
    expect(n.kcal).toBe(Math.round((660 + 875) / 4))
    expect(n.protein).toBe(Math.round(((138 + 17.5) / 4) * 10) / 10)
  })
  it('ohne Portionen = Gesamtmenge', () => expect(perPortion(items, null).kcal).toBe(1535))
  it('unbekannte Werte zählen nicht', () => expect(perPortion([{ ...items[0], kcal_100: null }], 1).kcal).toBeNull())
})

describe('Anzeige', () => {
  it('KI-Schätzung mit ≈', () => expect(kcalLabel({ kcal: 612.4, nutrition_source: 'ai' })).toBe('≈ 612 kcal'))
  it('gescannt ohne ≈', () => expect(kcalLabel({ kcal: 500, nutrition_source: 'scan' })).toBe('500 kcal'))
  it('Durchschnitt nur über Gerichte mit Werten', () => expect(avgKcal([{ kcal: 400 }, { kcal: null }, { kcal: 600 }])).toBe(500))
})

describe('Open Food Facts', () => {
  it('liest Produkt und Nährwerte', () => {
    const p = parseOff('4000000000000', { status: 1, product: { product_name_de: 'Skyr Natur', brands: 'Milbona, Lidl', product_quantity: '500', product_quantity_unit: 'g', nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: 4, fat_100g: 0.2 } } })
    expect(p).toMatchObject({ name: 'Skyr Natur', brand: 'Milbona', kcal_100: 63, protein_100: 11, unit: 'g', package_size: 500 })
  })
  it('rechnet kJ in kcal um', () => {
    const p = parseOff('1', { status: 1, product: { product_name: 'Saft', quantity: '1 l', nutriments: { energy_100g: 184 } } })
    expect(p?.kcal_100).toBe(44)
    expect(p?.unit).toBe('ml')
  })
  it('nicht gefunden', () => expect(parseOff('1', { status: 0 })).toBeNull())
  it('Barcode säubern', () => {
    expect(cleanBarcode(' 4006 3810 0012 0 ')).toBe('4006381000120')
    expect(cleanBarcode('123')).toBeNull()
  })
})

describe('Einkauf für 2 Erw. + Kind', () => {
  const R = (title: string, ingredients: string, servings: number | null) => ({ title, ingredients, servings }) as Pick<Recipe, 'title' | 'ingredients' | 'servings'>
  it('Faktor aus Portionen', () => {
    expect(portionFactor({ servings: 4 }, 2.5)).toBe(0.625)
    expect(portionFactor({ servings: null }, 2.5)).toBe(1)
  })
  it('rechnet Mengen um und rundet sinnvoll', () => {
    const m = mergeIngredients([R('Chili', '500 g Hackfleisch\n1 Dose Kidneybohnen\n3 Zwiebeln', 4)], { portions: 2.5 })
    const get = (n: string) => m.find((x) => x.name.toLowerCase().startsWith(n))?.quantity
    expect(get('hack')).toBe('320 g') // 312,5 → auf 10 g aufgerundet
    expect(get('kidney')).toBe('1 Dose') // 0,6 → 1
    expect(get('zwiebel')).toBe('2×') // 1,875 → 2
  })
  it('ohne Portionsangabe bleibt alles gleich', () => {
    const m = mergeIngredients([R('X', '125 g Butter', null)], { portions: 2.5 })
    expect(m[0].quantity).toBe('125 g')
  })
  it('Laden wird bei neuen Einträgen gesetzt', () => {
    const { inserts } = planShopping(mergeIngredients([R('X', '1 Gurke', 2)]), [] as ShoppingItem[], 'Aldi')
    expect(inserts[0].store).toBe('Aldi')
  })
})
