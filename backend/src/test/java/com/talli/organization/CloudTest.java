package com.talli.organization;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.core.ResponseBytes;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.*;
import software.amazon.awssdk.services.sqs.SqsClient;
import software.amazon.awssdk.services.sqs.model.*;

class CloudTest {

  @Test
  void localAndPrivateObjects() {
    var s3 = mock(S3Client.class);
    var org = UUID.randomUUID();
    var id = UUID.randomUUID();
    byte[] bytes = { 7, 4 };
    assertArrayEquals(bytes, new Documents("", null).store(org, id, bytes));
    var files = new Documents("private", s3);
    assertNull(files.store(org, id, bytes));
    verify(s3).putObject(
      argThat(
        (PutObjectRequest r) ->
          "private".equals(r.bucket()) &&
          (org + "/" + id).equals(r.key()) &&
          "*".equals(r.ifNoneMatch()) &&
          r.serverSideEncryption() == ServerSideEncryption.AES256
      ),
      any(RequestBody.class)
    );
    var request = GetObjectRequest.builder()
      .bucket("private")
      .key(org + "/" + id)
      .build();
    when(s3.getObjectAsBytes(request)).thenReturn(
      ResponseBytes.fromByteArray(GetObjectResponse.builder().build(), bytes)
    );
    assertArrayEquals(bytes, files.read(org, id, null));
    assertArrayEquals(bytes, files.read(org, id, bytes));
    verify(s3).getObjectAsBytes(request);
    verifyNoMoreInteractions(s3);
  }

  @Test
  void acknowledgeOnlyCommittedWork() {
    var client = mock(SqsClient.class);
    var id = UUID.randomUUID();
    var queue = new Delivery("main", "dead", client);
    when(client.receiveMessage(any(ReceiveMessageRequest.class))).thenReturn(
      ReceiveMessageResponse.builder()
        .messages(
          Message.builder().body(id.toString()).receiptHandle("h").build()
        )
        .build()
    );
    queue.receive(x -> false);
    assertThrows(IllegalStateException.class, () ->
      queue.receive(x -> {
        throw new IllegalStateException();
      })
    );
    verify(client, never()).deleteMessage(any(DeleteMessageRequest.class));
    queue.receive(id::equals);
    verify(client).deleteMessage(
      DeleteMessageRequest.builder().queueUrl("main").receiptHandle("h").build()
    );
    queue.send(id, true);
    verify(client).sendMessage(
      SendMessageRequest.builder()
        .queueUrl("dead")
        .messageBody(id.toString())
        .build()
    );
  }

  @Test
  void malformedDeliveryIsNotAcknowledged() {
    var client = mock(SqsClient.class);
    when(client.receiveMessage(any(ReceiveMessageRequest.class))).thenReturn(
      ReceiveMessageResponse.builder()
        .messages(Message.builder().body("bad").build())
        .build()
    );
    assertThrows(IllegalArgumentException.class, () ->
      new Delivery("q", "d", client).receive(x -> true)
    );
    verify(client, never()).deleteMessage(any(DeleteMessageRequest.class));
  }
}
