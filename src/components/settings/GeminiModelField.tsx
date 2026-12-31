// Champ « Modèle Gemini » des Paramètres.
import React, { useState } from 'react';
import { DEFAULT_GEMINI_MODEL, getGeminiModelOverride, setGeminiModelOverride } from '../../services/geminiModel';
import { TextField } from '../ui';

/** Modèle Gemini (sur cet appareil) : à changer si Google retire celui par défaut. */
export const GeminiModelField: React.FC = () => {
  const [value, setValue] = useState(getGeminiModelOverride());
  return (
    <TextField
      id="gemini-model"
      label="Modèle Gemini (facultatif)"
      value={value}
      placeholder={DEFAULT_GEMINI_MODEL}
      autoComplete="off"
      spellCheck={false}
      onChange={e => setValue(e.target.value)}
      onBlur={() => setGeminiModelOverride(value)}
      supporting="Laissez vide pour le modèle par défaut. Si Google retire un modèle, son message d'erreur indique le nom du remplaçant."
    />
  );
};
