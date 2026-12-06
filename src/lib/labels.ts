// Spanish UI labels for struggle categories
export const CATEGORY_TAG: Record<string, string> = {
  vocab_gap: "vocabulario",
  grammar: "gramática",
  spelling: "ortografía",
  accent: "acentos",
  register: "formalidad",
};

export const CATEGORY_INFO: Record<string, { title: string; blurb: string }> = {
  vocab_gap: { title: "Palabras que te faltaron", blurb: "Cuando cambiaste al inglés porque no te salía la palabra en español." },
  grammar: { title: "Gramática", blurb: "Construcciones que salieron un poquito chuecas." },
  spelling: { title: "Ortografía", blurb: "Letras que suenan igual pero no se escriben igual." },
  accent: { title: "Acentos que cambian la palabra", blurb: "Solo los que la convierten en otra palabra, como esta / está." },
  register: { title: "Formalidad", blurb: "Tú vs. usted, y sonar bien según con quién hablas." },
};
