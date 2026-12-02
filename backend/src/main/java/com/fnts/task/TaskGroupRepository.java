package com.fnts.task;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface TaskGroupRepository extends JpaRepository<TaskGroup, Long> {

    /** The user's groups in the order they were made. */
    List<TaskGroup> findByUserIdOrderByIdAsc(Long userId);

    /** The user's groups in the order they chose. */
    List<TaskGroup> findByUserIdOrderBySortOrderAscIdAsc(Long userId);

    Optional<TaskGroup> findTopByUserIdOrderBySortOrderDesc(Long userId);

    Optional<TaskGroup> findByIdAndUserId(Long id, Long userId);

    long countByUserId(Long userId);
}
