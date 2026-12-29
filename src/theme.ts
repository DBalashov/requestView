import { definePreset } from '@primeuix/themes'
import Aura from '@primeuix/themes/aura'

/** Aura с синим акцентом и плотными серыми заголовками секций, как в образце. */
export const preset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '{blue.50}',
      100: '{blue.100}',
      200: '{blue.200}',
      300: '{blue.300}',
      400: '{blue.400}',
      500: '{blue.500}',
      600: '{blue.600}',
      700: '{blue.700}',
      800: '{blue.800}',
      900: '{blue.900}',
      950: '{blue.950}',
    },
  },
  components: {
    accordion: {
      header: {
        padding: '0.75rem 1rem',
        background: '{surface.100}',
        hoverBackground: '{surface.100}',
        activeBackground: '{surface.100}',
        activeHoverBackground: '{surface.100}',
      },
      content: { padding: '1rem' },
    },
  },
})
