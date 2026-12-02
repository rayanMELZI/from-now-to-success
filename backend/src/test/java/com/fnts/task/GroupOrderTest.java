package com.fnts.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.fnts.common.ApiException;
import com.fnts.user.UserRepository;

class GroupOrderTest {

    private static final Long USER = 1L;

    private TaskGroupRepository groups;
    private TaskService service;

    @BeforeEach
    void setUp() {
        groups = mock(TaskGroupRepository.class);
        service = new TaskService(mock(TaskRepository.class), mock(TaskTagRepository.class),
                groups, mock(UserRepository.class));
    }

    /** Groups 1..n, all still at the default position, as the migration may leave ties. */
    private void have(long... ids) {
        List<TaskGroup> all = new ArrayList<>();
        for (long id : ids) {
            TaskGroup group = new TaskGroup();
            group.setId(id);
            group.setName("g" + id);
            group.setColor("sky");
            all.add(group);
        }
        when(groups.findByUserIdOrderBySortOrderAscIdAsc(USER)).thenReturn(all);
    }

    private static List<Long> ids(List<TaskDtos.GroupResponse> order) {
        return order.stream().map(TaskDtos.GroupResponse::id).toList();
    }

    @Test
    void theWholeListTakesTheNewOrder() {
        have(1, 2, 3);
        assertEquals(List.of(3L, 1L, 2L), ids(service.reorderGroups(USER, List.of(3L, 1L, 2L))));
    }

    @Test
    void movingSomeLeavesTheOthersInPlace() {
        have(1, 2, 3, 4);
        // Only 2 and 4 on screen: they swap, 1 and 3 stay put.
        assertEquals(List.of(1L, 4L, 3L, 2L), ids(service.reorderGroups(USER, List.of(4L, 2L))));
    }

    @Test
    void anUnknownGroupIsRefused() {
        have(1, 2);
        assertThrows(ApiException.class, () -> service.reorderGroups(USER, List.of(2L, 9L)));
    }

    @Test
    void aGroupTwiceIsRefused() {
        have(1, 2);
        assertThrows(ApiException.class, () -> service.reorderGroups(USER, List.of(1L, 1L)));
    }
}
