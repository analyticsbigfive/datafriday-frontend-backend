-- Ligne de staff dont les horaires viennent de l'optimisation par la courbe de transactions par
-- minute prédite (Event Predict, onglet RH). Une telle ligne ne suit plus la fenêtre pleine de
-- l'event : elle garde ses horaires, bornés à la fenêtre.
ALTER TABLE "EventStaffLine" ADD COLUMN "scheduleOptimized" BOOLEAN NOT NULL DEFAULT false;
