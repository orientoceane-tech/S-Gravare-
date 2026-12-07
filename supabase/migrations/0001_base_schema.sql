-- ============================================================================
-- COURONNE D'OBSIDIENNE — SCHÉMA MULTIJOUEUR SUPABASE
-- À exécuter dans l'éditeur SQL Supabase (SQL Editor -> New Query -> Run)
-- ============================================================================

-- 1. Table des Héros (Sauvegarde Cloud + Profil public d'Arène JcJ)
CREATE TABLE IF NOT EXISTS public.heroes (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  hero_name TEXT NOT NULL,
  clan_tag TEXT DEFAULT 'NOIR',
  lineage TEXT NOT NULL DEFAULT 'valdris',
  class_id TEXT NOT NULL DEFAULT 'executeur',
  level INT NOT NULL DEFAULT 1,
  honor INT NOT NULL DEFAULT 50,
  power INT NOT NULL DEFAULT 200,
  atk INT NOT NULL DEFAULT 45,
  max_hp INT NOT NULL DEFAULT 350,
  def INT NOT NULL DEFAULT 22,
  crit NUMERIC NOT NULL DEFAULT 12,
  save_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.heroes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Lecture publique des profils pour Arène et Classement"
  ON public.heroes FOR SELECT
  USING (true);

CREATE POLICY "Insertion de son propre héros"
  ON public.heroes FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Mise à jour de son propre héros"
  ON public.heroes FOR UPDATE
  USING (auth.uid() = user_id);

-- 2. Rapports d'Arène & Vengeance entre vrais joueurs
CREATE TABLE IF NOT EXISTS public.arena_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attacker_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  attacker_name TEXT NOT NULL,
  attacker_clan TEXT DEFAULT 'SOLO',
  attacker_power INT NOT NULL DEFAULT 200,
  attacker_lineage TEXT NOT NULL DEFAULT 'valdris',
  attacker_class TEXT NOT NULL DEFAULT 'executeur',
  defender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attacker_won BOOLEAN NOT NULL DEFAULT true,
  revenged BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.arena_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Lecture de ses propres rapports de défense"
  ON public.arena_logs FOR SELECT
  USING (auth.uid() = defender_id OR auth.uid() = attacker_id);

CREATE POLICY "Enregistrement d'un combat d'Arène"
  ON public.arena_logs FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Marquer une vengeance comme effectuée"
  ON public.arena_logs FOR UPDATE
  USING (auth.uid() = defender_id);

-- 3. Chat de Taverne en direct
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_name TEXT NOT NULL,
  badge TEXT NOT NULL DEFAULT '⚔️ Niv.1',
  channel TEXT NOT NULL DEFAULT 'Monde',
  message TEXT NOT NULL,
  highlight BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Lecture publique du chat"
  ON public.chat_messages FOR SELECT
  USING (true);

CREATE POLICY "Envoi de messages par les joueurs connectés"
  ON public.chat_messages FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);
