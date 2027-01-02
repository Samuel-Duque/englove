import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Gamepad2,
  Layers,
  Link2,
  ListOrdered,
  Move,
  Play,
  RotateCcw,
  Star,
  Tent,
  Timer,
} from "lucide-react";
import {
  AgeSegment,
  GAME_MECHANIC_LABELS,
  Level,
  getGameMotivationMessage,
  scoreToGameStars,
  type GameMechanic,
  type StudentGameCard,
  type UnitRef,
} from "@upward-english/shared";
import { FoxExplorerIllustration } from "../../../components/fox-explorer-illustration";
import { ListenButton } from "../../../components/listen-button";
import styles from "./games-camp.module.css";

const mechanicIcons = {
  match: Link2,
  order_words: ListOrdered,
  drag_drop: Move,
  memory: Layers,
  timed_choice: Timer,
} satisfies Record<GameMechanic, typeof Gamepad2>;

const filters = [
  { value: "all", label: "Todos" },
  { value: "pending", label: "Por practicar" },
  { value: "completed", label: "Jugados" },
] as const;

type GameFilter = (typeof filters)[number]["value"];
type LevelFilter = "all" | Level;

const levelFilterOptions: ReadonlyArray<{ value: LevelFilter; label: string }> = [
  { value: "all", label: "Todos" },
  { value: Level.A1, label: "A1" },
  { value: Level.A2, label: "A2" },
  { value: Level.B1, label: "B1" },
  { value: Level.B2, label: "B2" },
];

interface KidsGamesCampProps {
  games: StudentGameCard[];
  filteredGames: StudentGameCard[];
  filter: GameFilter;
  onFilterChange: (filter: GameFilter) => void;
  levelFilter?: LevelFilter;
  onLevelFilterChange?: (level: LevelFilter) => void;
  availableUnits?: UnitRef[];
  unitFilter?: "all" | string;
  onUnitFilterChange?: (unitId: "all" | string) => void;
  studentLevel?: Level | string | null;
  gamesEnabled: boolean;
  catalogAvailable: boolean;
  queryError: Error | null;
  queryErrorMessage: string | null;
  onRetryQuery: () => void;
  isRetryingQuery: boolean;
  isWaitingForNetwork: boolean;
  actionError: string | null;
  onDismissActionError: () => void;
  startingGameId: string | null;
  onStart: (game: StudentGameCard) => void;
}

function bestStars(game: StudentGameCard) {
  return (
    game.bestStars ??
    (game.bestScore == null
      ? (game.lastStars ?? 0)
      : scoreToGameStars(game.bestScore))
  );
}

function CampGameCard({
  game,
  startingGameId,
  onStart,
}: Pick<KidsGamesCampProps, "startingGameId" | "onStart"> & {
  game: StudentGameCard;
}) {
  const MechanicIcon = game.mechanic ? mechanicIcons[game.mechanic] : Gamepad2;
  const stars = bestStars(game);
  const isCompleted = game.status === "completed";
  const resumeId =
    game.status === "in_progress" ? game.inProgressAttemptId : null;
  const isStarting = startingGameId === game.id;
  const motivation =
    game.bestScore == null && stars === 0
      ? "¡Juega para ganar tus primeras estrellas!"
      : getGameMotivationMessage(
          game.bestScore ?? (stars === 3 ? 4.5 : stars === 2 ? 3.5 : 1.5),
          AgeSegment.kids,
        );

  return (
    <article
      className={styles.card}
      data-status={game.status}
      aria-labelledby={`game-title-${game.id}`}
    >
      <div className={styles.cardTop}>
        <span className={styles.mechanic}>
          {game.mechanic ? GAME_MECHANIC_LABELS[game.mechanic] : "Microjuego"}
        </span>
        <span>Nivel {game.level}</span>
      </div>
      <div className={styles.cardBody}>
        <div className={styles.titleRow}>
          <span className={styles.mechanicIcon} aria-hidden="true">
            <MechanicIcon size={28} />
          </span>
          <h2 id={`game-title-${game.id}`} lang="en">
            {game.title}
          </h2>
          <ListenButton text={game.title} />
        </div>
        {game.unit && (
          <span className={styles.unitBadge} data-testid="student-card-unit-badge">
            <span lang="en">{game.unit.title}</span>
          </span>
        )}
        <div className={styles.practice}>
          <div
            className={styles.stars}
            role="img"
            aria-label={`Estrellas de práctica: ${stars} de 3`}
          >
            {[1, 2, 3].map((star) => (
              <Star
                key={star}
                size={24}
                fill={star <= stars ? "var(--yellow)" : "var(--border-soft)"}
                aria-hidden="true"
              />
            ))}
          </div>
          <span>
            {game.attemptsCount}{" "}
            {game.attemptsCount === 1 ? "partida" : "partidas"}
          </span>
        </div>
        <p className={styles.motivation}>{motivation}</p>
        {resumeId ? (
          <Link
            href={`/actividad/${resumeId}`}
            className={styles.action}
            data-action="resume"
          >
            <Play size={18} aria-hidden="true" />
            Reanudar partida
          </Link>
        ) : (
          <button
            type="button"
            className={styles.action}
            data-action={isCompleted ? "replay" : "play"}
            disabled={startingGameId !== null}
            onClick={() => onStart(game)}
          >
            {isCompleted ? (
              <RotateCcw size={18} aria-hidden="true" />
            ) : (
              <Play size={18} aria-hidden="true" />
            )}
            {isStarting
              ? "Iniciando…"
              : isCompleted
                ? "Jugar de nuevo"
                : "Jugar"}
          </button>
        )}
      </div>
    </article>
  );
}

export function KidsGamesCamp({
  games,
  filteredGames,
  filter,
  onFilterChange,
  levelFilter = "all",
  onLevelFilterChange,
  availableUnits = [],
  unitFilter = "all",
  onUnitFilterChange,
  studentLevel = null,
  gamesEnabled,
  catalogAvailable,
  queryError,
  queryErrorMessage,
  onRetryQuery,
  isRetryingQuery,
  isWaitingForNetwork,
  actionError,
  onDismissActionError,
  ...cardActions
}: KidsGamesCampProps) {
  const [dismissedQueryError, setDismissedQueryError] = useState<Error | null>(
    null,
  );

  if (!gamesEnabled && !queryError && !isWaitingForNetwork) {
    return (
      <div className={styles.camp}>
        <div className={styles.notice}>
          <FoxExplorerIllustration />
          <h1>Microjuegos no disponibles</h1>
          <p>
            El Campamento de Microjuegos aún no está abierto. Tu profesora lo
            activará pronto.
          </p>
          <Link href="/inicio" className={styles.action} data-action="play">
            <ArrowLeft size={18} aria-hidden="true" />
            Volver al inicio
          </Link>
        </div>
      </div>
    );
  }

  const visibleQueryError =
    queryError !== dismissedQueryError ? queryError : null;
  const completedCount = games.filter(
    (game) => game.status === "completed",
  ).length;
  const counts = {
    all: games.length,
    pending: games.length - completedCount,
    completed: completedCount,
  };
  const showCatalog = gamesEnabled && catalogAvailable;

  return (
    <div className={styles.camp}>
      <header className={styles.banner}>
        <div className={styles.bannerIntro}>
          <span className={styles.bannerIcon} aria-hidden="true">
            <Tent size={32} />
          </span>
          <div>
            <h1>Campamento de Microjuegos</h1>
            <p>Practica inglés cuando quieras. ¡Juega y gana estrellas!</p>
          </div>
        </div>
        {showCatalog && (
          <div className={styles.totals}>
            <p>
              <Star size={19} fill="var(--yellow)" aria-hidden="true" />
              <span>
                Estrellas de práctica:{" "}
                <strong>
                  {games.reduce((sum, game) => sum + bestStars(game), 0)} /{" "}
                  {games.length * 3}
                </strong>
              </span>
            </p>
            <p>
              <Gamepad2 size={19} aria-hidden="true" />
              <span>
                Partidas jugadas:{" "}
                <strong>
                  {games.reduce((sum, game) => sum + game.attemptsCount, 0)}
                </strong>
              </span>
            </p>
          </div>
        )}
      </header>

      {(actionError || visibleQueryError) && (
        <div className={styles.alert}>
          <p role="alert">{actionError ?? queryErrorMessage ?? visibleQueryError?.message}</p>
          <div className={styles.alertActions}>
            {!actionError && visibleQueryError && (
              <button
                type="button"
                className={styles.alertRetry}
                disabled={isRetryingQuery}
                onClick={() => {
                  setDismissedQueryError(null);
                  onRetryQuery();
                }}
              >
                {isRetryingQuery ? "Reintentando…" : "Reintentar"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (actionError) onDismissActionError();
                else setDismissedQueryError(queryError);
              }}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {isWaitingForNetwork && (
        <p className={styles.notice} role="status">
          El campamento se cargará cuando vuelva la conexión.
        </p>
      )}

      {showCatalog && (
        <>
          <div
            className={styles.filters}
            role="group"
            aria-label="Filtrar microjuegos"
          >
            {filters.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => onFilterChange(value)}
              >
                {label} ({counts[value]})
              </button>
            ))}
          </div>

          {onLevelFilterChange && (
            <div
              className={styles.filters}
              role="group"
              aria-label="Filtrar microjuegos por nivel"
            >
              {levelFilterOptions.map(({ value, label }) => {
                const isStudentLevel = studentLevel !== null && value === studentLevel;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={levelFilter === value}
                    onClick={() => onLevelFilterChange(value)}
                  >
                    {label}
                    {isStudentLevel ? " · Tu nivel" : ""}
                  </button>
                );
              })}
            </div>
          )}

          {onUnitFilterChange && availableUnits.length > 0 && (
            <div
              className={styles.filters}
              role="group"
              aria-label="Filtrar microjuegos por unidad"
              data-testid="student-games-unit-filter"
            >
              <button
                type="button"
                aria-pressed={unitFilter === "all"}
                onClick={() => onUnitFilterChange("all")}
              >
                Todas las unidades
              </button>
              {availableUnits.map((unit) => (
                <button
                  key={unit.id}
                  type="button"
                  aria-pressed={unitFilter === unit.id}
                  onClick={() => onUnitFilterChange(unit.id)}
                >
                  <span lang="en">{unit.title}</span>
                </button>
              ))}
            </div>
          )}

          {filteredGames.length ? (
            <div className={styles.grid}>
              {filteredGames.map((game) => (
                <CampGameCard key={game.id} game={game} {...cardActions} />
              ))}
            </div>
          ) : (
            <div className={styles.notice} role="status">
              <FoxExplorerIllustration />
              {levelFilter !== "all" || unitFilter !== "all" ? (
                <>
                  <p>
                    {unitFilter !== "all"
                      ? "No hay juegos que coincidan con la unidad seleccionada."
                      : `No hay juegos publicados en el nivel ${levelFilter} todavía.`}
                  </p>
                  <button
                    type="button"
                    className={styles.action}
                    data-action="play"
                    onClick={() => {
                      onLevelFilterChange?.("all");
                      onUnitFilterChange?.("all");
                      onFilterChange("all");
                    }}
                  >
                    Ver todos los juegos
                  </button>
                </>
              ) : (
                <p>
                  Todavía no hay juegos publicados en esta pestaña. ¡Vuelve
                  pronto!
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
