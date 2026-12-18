package com.talli.organization;

import java.time.Duration;
import java.util.UUID;
import java.util.function.Predicate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.sqs.SqsClient;
import software.amazon.awssdk.services.sqs.model.*;

@Component
class Delivery implements AutoCloseable {

  private final SqsClient client;
  private final String queue, dead;

  @org.springframework.beans.factory.annotation.Autowired
  Delivery(
    @Value("${TALLI_QUEUE:}") String queue,
    @Value("${TALLI_DLQ:}") String dead
  ) {
    this(
      queue,
      dead,
      queue.isBlank()
        ? null
        : SqsClient.builder()
            .overrideConfiguration(c ->
              c.apiCallTimeout(Duration.ofSeconds(10))
            )
            .build()
    );
  }

  Delivery(String queue, String dead, SqsClient client) {
    if (queue.isBlank() != dead.isBlank()) throw new IllegalArgumentException(
      "Configure both queues"
    );
    this.queue = queue;
    this.dead = dead;
    this.client = client;
  }

  boolean local() {
    return client == null;
  }

  void send(UUID id, boolean failed) {
    client.sendMessage(
      SendMessageRequest.builder()
        .queueUrl(failed ? dead : queue)
        .messageBody(id.toString())
        .build()
    );
  }

  void receive(Predicate<UUID> committed) {
    var response = client.receiveMessage(
      ReceiveMessageRequest.builder()
        .queueUrl(queue)
        .waitTimeSeconds(2)
        .maxNumberOfMessages(1)
        .build()
    );
    for (Message message : response.messages()) {
      // Malformed messages are left for the queue's redrive policy.
      UUID id = UUID.fromString(message.body());
      if (committed.test(id)) client.deleteMessage(
        DeleteMessageRequest.builder()
          .queueUrl(queue)
          .receiptHandle(message.receiptHandle())
          .build()
      );
    }
  }

  public void close() {
    if (client != null) client.close();
  }
}
