/* Cấu hình Tailwind CDN: màu thương hiệu + font. Phải nạp ngay sau tailwind CDN. */
tailwind.config = {
  theme: {
    extend: {
      colors: {
        ink: '#0f172a',
        brand: { DEFAULT: '#f97316', dark: '#ea580c', red: '#ef4444' }
      },
      fontFamily: { sans: ['"Be Vietnam Pro"', 'ui-sans-serif', 'system-ui', 'sans-serif'] }
    }
  }
};
