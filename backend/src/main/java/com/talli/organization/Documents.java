package com.talli.organization;

import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.*;

@Component
class Documents implements AutoCloseable {

  private final S3Client client;
  private final String bucket;

  @org.springframework.beans.factory.annotation.Autowired
  Documents(@Value("${TALLI_BUCKET:}") String bucket) {
    this(
      bucket,
      bucket.isBlank()
        ? null
        : S3Client.builder()
            .overrideConfiguration(c ->
              c.apiCallTimeout(Duration.ofSeconds(20))
            )
            .build()
    );
  }

  Documents(String bucket, S3Client client) {
    this.bucket = bucket;
    this.client = client;
  }

  // Local installations persist bytes in the same database transaction.
  byte[] store(UUID org, UUID id, byte[] body) {
    if (client == null) return body;
    var request = PutObjectRequest.builder()
      .bucket(bucket)
      .key(org + "/" + id)
      .ifNoneMatch("*")
      .serverSideEncryption(ServerSideEncryption.AES256)
      .build();
    client.putObject(request, RequestBody.fromBytes(body));
    return null;
  }

  byte[] read(UUID org, UUID id, byte[] local) {
    if (local != null) return local;
    if (client == null) throw new IllegalStateException(
      "Document storage unavailable"
    );
    return client
      .getObjectAsBytes(
        GetObjectRequest.builder()
          .bucket(bucket)
          .key(org + "/" + id)
          .build()
      )
      .asByteArray();
  }

  public void close() {
    if (client != null) client.close();
  }
}
