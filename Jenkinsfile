pipeline {
    agent any
    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        timeout(time: 10, unit: 'MINUTES')
    }
    stages {
        stage('Checkout') {
            steps {
                deleteDir()
                script {
                    def revision = checkout scm
                    echo "Repository: Raheel-ahm/Specpilot | Branch: ${revision.GIT_BRANCH} | Commit: ${revision.GIT_COMMIT}"
                }
                sh '''
                    set -eu
                    test -f frontend/package.json
                    test -f backend/package.json
                    test -f ai-service/requirements.txt
                    echo "Checkout successful"
                '''
            }
        }
        stage('Docker') {
            steps {
                sh 'docker version'
            }
        }
        stage('Kubernetes access') {
            steps {
                sh '''
                    set -eu
                    kubectl auth can-i create deployments -n specpilot
                    kubectl get secret dockerhub-secret -n specpilot -o name
                '''
            }
        }
    }
}
