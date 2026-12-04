import type { EventPublisher } from "../events/domain-events";
import type { Repositories, UnitOfWork } from "../interfaces/repositories";
import type { Clock, Logger } from "../interfaces/services";

/** Dependencies shared by core services. Optional ones default to no-ops / the system clock. */
export interface CoreDependencies {
  repositories: Repositories;
  unitOfWork: UnitOfWork;
  clock?: Clock;
  events?: EventPublisher;
  logger?: Logger;
}
